use serde::{Deserialize, Serialize};
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Day {
    pub date: String,
    pub count: u32,
    pub level: u8,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Calendar {
    pub captured: String,
    pub days: Vec<Day>,
}
pub const INITIAL_BYTE: u8 = 12;
pub fn describe(value: u8) -> (String, String, String) {
    let ascii = match value {
        32 => "space".into(),
        33..=126 => format!("'{}'", value as char),
        0..=31 | 127 => "control".into(),
        _ => "outside ASCII".into(),
    };
    let parts: Vec<String> = (0..8)
        .rev()
        .map(|n| 1_u8 << n)
        .filter(|n| value & n != 0)
        .map(|n| n.to_string())
        .collect();
    let sum = if parts.is_empty() {
        "0".into()
    } else {
        parts.join(" + ")
    };
    (format!("0x{value:02X}"), ascii, format!("{sum} = {value}"))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn round_trip() {
        for n in 0..=255 {
            let (hex, _, sum) = describe(n);
            assert_eq!(u8::from_str_radix(&hex[2..], 16), Ok(n));
            assert_eq!(
                sum.split(" = ")
                    .next()
                    .unwrap()
                    .split(" + ")
                    .map(|x| x.parse::<u16>().unwrap())
                    .sum::<u16>(),
                n as u16
            );
        }
        assert_eq!(describe(INITIAL_BYTE).0, "0x0C");
    }
}
pub mod calendar;
pub mod repositories;
pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}
#[cfg(not(target_arch = "wasm32"))]
pub mod service;
