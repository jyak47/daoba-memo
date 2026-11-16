//! Bounded public webpage retrieval. Article markup is never executed.
use reqwest::{redirect, Client, Url};
use std::{net::{IpAddr, ToSocketAddrs}, time::{Duration, Instant}};

fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => !v.is_private() && !v.is_loopback() && !v.is_link_local()
            && !v.is_unspecified() && !v.is_multicast() && !v.is_broadcast()
            && v.octets()[0] != 0 && v.octets()[0] < 224
            && !(v.octets()[0] == 100 && (64..=127).contains(&v.octets()[1])),
        IpAddr::V6(v) => v.to_ipv4_mapped().map(|v| public_ip(IpAddr::V4(v)))
            .unwrap_or_else(|| v.segments()[0] & 0xe000 == 0x2000),
    }
}

pub(crate) fn article_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value.trim()).map_err(|_| "请粘贴有效的网页或微信文章链接。")?;
    let host = url.host_str().unwrap_or("").trim_end_matches('.').to_lowercase();
    let ip = host.trim_matches(['[', ']']).parse::<IpAddr>().ok();
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty()
        || url.password().is_some() || url.port().is_some() || value.len() > 4096
        || host.is_empty() || host == "localhost" || host.ends_with(".localhost")
        || host.ends_with(".local") || (!host.contains('.') && ip.is_none())
        || ip.is_some_and(|ip| !public_ip(ip)) {
        return Err("请使用公开网页的 HTTP / HTTPS 链接，不支持本机或内网地址。".into());
    }
    Ok(url)
}

// Retain the command name so existing frontend clients remain compatible.
#[tauri::command]
pub async fn fetch_wechat_article(url: String) -> Result<String, String> {
    let mut url = article_url(&url)?;
    let started = Instant::now();
    for hop in 0..=3 {
        let host = url.host_str().unwrap().trim_matches(['[', ']']).to_owned();
        let port = url.port_or_known_default().unwrap();
        let lookup = host.clone();
        let addrs = tauri::async_runtime::spawn_blocking(move || {
            (lookup.as_str(), port).to_socket_addrs().map(|a| a.collect::<Vec<_>>())
        }).await.map_err(|_| "无法解析网页地址。")?
            .map_err(|_| "无法解析网页地址，请重试或粘贴正文。")?;
        if addrs.is_empty() || addrs.iter().any(|a| !public_ip(a.ip())) {
            return Err("该网页地址无法读取，请使用公开网页链接。".into());
        }
        let remaining = Duration::from_secs(25).checked_sub(started.elapsed())
            .filter(|d| !d.is_zero()).ok_or("网页读取超时，请粘贴正文识别。")?;
        // Pin checked DNS results for this hop and check every redirect again.
        let client = Client::builder().no_proxy().timeout(remaining)
            .redirect(redirect::Policy::none()).resolve_to_addrs(&host, &addrs)
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36")
            .build().map_err(|_| "无法建立网页连接，请粘贴正文识别。")?;
        let mut response = client.get(url.clone()).send().await
            .map_err(|_| "网页读取失败或超时，请打开原文，复制正文后粘贴识别。")?;
        if response.status().is_redirection() {
            let target = response.headers().get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok()).ok_or("网页跳转异常，请粘贴正文识别。")?;
            if hop == 3 { return Err("网页跳转次数过多，请粘贴正文识别。".into()); }
            url = article_url(url.join(target).map_err(|_| "网页跳转地址无效。")?.as_str())?;
            continue;
        }
        if !response.status().is_success() {
            return Err("网站暂不允许读取这篇内容，请复制正文后粘贴识别。".into());
        }
        let content_type = response.headers().get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
        if !content_type.is_empty() && !content_type.contains("text/html") && !content_type.contains("application/xhtml+xml") {
            return Err("该链接不是网页正文，请打开对应网页或复制文字识别。".into());
        }
        const LIMIT: usize = 10 * 1024 * 1024;
        if response.content_length().is_some_and(|size| size > LIMIT as u64) {
            return Err("网页过大，请复制需要的正文后粘贴识别。".into());
        }
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| "网页下载中断，请重试或粘贴正文。")? {
            if body.len() + chunk.len() > LIMIT { return Err("网页过大，请粘贴正文识别。".into()); }
            body.extend_from_slice(&chunk);
        }
        // Common Chinese sites still use GBK. Honor headers or an HTML charset.
        let head = String::from_utf8_lossy(&body[..body.len().min(8192)]).to_lowercase();
        let hint = if content_type.contains("charset=") { &content_type } else { &head };
        let encoding = hint.split("charset=").nth(1).map(|s| s.trim_start_matches([' ', '\'', '"'])
            .split([' ', '\'', '"', ';', '>', '/']).next().unwrap_or("utf-8"))
            .and_then(|s| encoding_rs::Encoding::for_label(s.as_bytes())).unwrap_or(encoding_rs::UTF_8);
        let (text, _, _) = encoding.decode(&body);
        return Ok(text.into_owned());
    }
    Err("无法读取网页，请粘贴正文识别。".into())
}

#[tauri::command]
pub async fn open_article(url: String) -> Result<(), String> {
    crate::updates::open_target(article_url(&url)?.as_str())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Requires public network access; run explicitly for release smoke checks"]
    fn live_public_articles() {
        tauri::async_runtime::block_on(async {
            for url in ["https://example.com/", "https://mp.weixin.qq.com/s/kdPiIHFmjVQ-YLeLJgRM6w"] {
                let html = fetch_wechat_article(url.into()).await.expect(url);
                assert!(html.to_lowercase().contains("<html"));
                println!("Fetched {url}: {} bytes", html.len());
            }
        });
    }
    #[test]
    fn accepts_public_web_and_wechat_urls() {
        for valid in ["https://mp.weixin.qq.com/s/example", "https://example.com/contest?year=2027", "http://www.example.org/news"] {
            assert!(article_url(valid).is_ok(), "{valid}");
        }
        for invalid in ["javascript:alert(1)", "https://user@example.com/a", "https://example.com:444/a",
            "file:///etc/passwd", "https://127.0.0.1/a", "http://10.0.0.2/a", "http://localhost/a",
            "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://169.254.169.254/", "http://100.100.100.200/"] {
            assert!(article_url(invalid).is_err(), "{invalid}");
        }
    }
    #[test]
    fn dns_and_redirect_targets_must_have_public_addresses() {
        for ip in ["127.0.0.1", "192.168.1.1", "172.16.0.1", "10.1.2.3", "169.254.1.1", "100.127.1.2", "::1", "fc00::1", "fe80::1", "::ffff:10.0.0.1"] {
            assert!(!public_ip(ip.parse().unwrap()), "{ip}");
        }
        assert!(public_ip("8.8.8.8".parse().unwrap()));
        assert!(public_ip("2606:4700:4700::1111".parse().unwrap()));
    }
}
