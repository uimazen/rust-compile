use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub enum VdfValue {
    Str(String),
    Map(HashMap<String, VdfValue>),
}

impl VdfValue {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            VdfValue::Str(s) => Some(s.as_str()),
            VdfValue::Map(_) => None,
        }
    }

    pub fn as_map(&self) -> Option<&HashMap<String, VdfValue>> {
        match self {
            VdfValue::Map(m) => Some(m),
            VdfValue::Str(_) => None,
        }
    }

    pub fn get_ci(&self, key: &str) -> Option<&VdfValue> {
        let map = self.as_map()?;
        if let Some(exact) = map.get(key) {
            return Some(exact);
        }
        let lower = key.to_ascii_lowercase();
        map.iter()
            .find(|(k, _)| k.to_ascii_lowercase() == lower)
            .map(|(_, v)| v)
    }

    pub fn get_str_ci(&self, key: &str) -> Option<&str> {
        self.get_ci(key).and_then(|v| v.as_str())
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Str(String),
    LBrace,
    RBrace,
}

fn tokenize(input: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '/' && i + 1 < chars.len() && chars[i + 1] == '/' {
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        match c {
            '{' => {
                tokens.push(Token::LBrace);
                i += 1;
            }
            '}' => {
                tokens.push(Token::RBrace);
                i += 1;
            }
            '"' => {
                i += 1;
                let mut s = String::new();
                let mut closed = false;
                while i < chars.len() {
                    if chars[i] == '\\' && i + 1 < chars.len() {
                        match chars[i + 1] {
                            'n' => s.push('\n'),
                            't' => s.push('\t'),
                            '"' => s.push('"'),
                            '\\' => s.push('\\'),
                            other => s.push(other),
                        }
                        i += 2;
                    } else if chars[i] == '"' {
                        closed = true;
                        i += 1;
                        break;
                    } else {
                        s.push(chars[i]);
                        i += 1;
                    }
                }
                if !closed {
                    return Err("Unterminated string literal in VDF".to_string());
                }
                tokens.push(Token::Str(s));
            }
            _ => {
                let mut s = String::new();
                while i < chars.len()
                    && !chars[i].is_whitespace()
                    && chars[i] != '{'
                    && chars[i] != '}'
                    && chars[i] != '"'
                {
                    s.push(chars[i]);
                    i += 1;
                }
                tokens.push(Token::Str(s));
            }
        }
    }

    Ok(tokens)
}

fn parse_map(tokens: &[Token], idx: &mut usize, top_level: bool) -> Result<HashMap<String, VdfValue>, String> {
    let mut map = HashMap::new();

    while *idx < tokens.len() {
        match &tokens[*idx] {
            Token::RBrace => {
                if top_level {
                    return Err("Unexpected '}' at top level".to_string());
                }
                *idx += 1;
                return Ok(map);
            }
            Token::Str(key) => {
                let key = key.clone();
                *idx += 1;
                if *idx >= tokens.len() {
                    return Err(format!("Expected value after VDF key '{key}'"));
                }
                match &tokens[*idx] {
                    Token::Str(val) => {
                        map.insert(key, VdfValue::Str(val.clone()));
                        *idx += 1;
                    }
                    Token::LBrace => {
                        *idx += 1;
                        let nested = parse_map(tokens, idx, false)?;
                        map.insert(key, VdfValue::Map(nested));
                    }
                    Token::RBrace => {
                        return Err(format!("Unexpected '}}' after key '{key}'"));
                    }
                }
            }
            Token::LBrace => {
                return Err("Unexpected '{' where key was expected".to_string());
            }
        }
    }

    Ok(map)
}

pub fn parse_vdf(input: &str) -> Result<VdfValue, String> {
    let tokens = tokenize(input)?;
    let mut idx = 0;
    let map = parse_map(&tokens, &mut idx, true)?;
    Ok(VdfValue::Map(map))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_steam_libraryfolders() {
        let sample = r#"
            "libraryfolders"
            {
                "0"
                {
                    "path" "C:\\Program Files (x86)\\Steam"
                    "apps"
                    {
                        "1245620" "64424509440"
                    }
                }
            }
        "#;
        let root = parse_vdf(sample).expect("parse ok");
        let libs = root.get_ci("libraryfolders").unwrap();
        let zero = libs.get_ci("0").unwrap();
        assert_eq!(zero.get_str_ci("path"), Some("C:\\Program Files (x86)\\Steam"));
    }
}