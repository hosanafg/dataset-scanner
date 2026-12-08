use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YoloLabelSummary {
    pub is_empty: bool,
    pub box_count: u32,
    pub class_ids: Vec<u32>,
    pub class_counts: Vec<(u32, u32)>,
    pub is_multiclass: bool,
    pub malformed_lines: u32,
}

/// Faz parsing de um arquivo `.txt` no padrão YOLO (detecção e segmentação).
pub fn parse_yolo_label_impl(content: &str) -> YoloLabelSummary {
    let mut box_count: u32 = 0;
    let mut malformed_lines: u32 = 0;
    let mut unique_classes: BTreeSet<u32> = BTreeSet::new();
    let mut counts: std::collections::BTreeMap<u32, u32> = std::collections::BTreeMap::new();

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }

        let mut parts = line.split_whitespace();
        let class_ok = parts.next().and_then(|s| s.parse::<u32>().ok());
        let coords: Vec<f64> = parts.filter_map(|s| s.parse::<f64>().ok()).collect();

        // Padrão YOLO: class_id + pelo menos 4 coordenadas numéricas finitas
        let valid_coords = coords.len() >= 4 && coords.iter().all(|v| v.is_finite());

        match (class_ok, valid_coords) {
            (Some(cid), true) => {
                box_count += 1;
                unique_classes.insert(cid);
                *counts.entry(cid).or_insert(0) += 1;
            }
            _ => {
                malformed_lines += 1;
            }
        }
    }

    let class_ids: Vec<u32> = unique_classes.into_iter().collect();
    let class_counts: Vec<(u32, u32)> = counts.into_iter().collect();
    let is_empty = box_count == 0 && malformed_lines == 0;
    let is_multiclass = class_ids.len() > 1;

    YoloLabelSummary {
        is_empty,
        box_count,
        class_ids,
        class_counts,
        is_multiclass,
        malformed_lines,
    }
}

/// Reescreve o ID da classe no início de cada linha válida de um `.txt` YOLO (RF12 / CA-13).
pub fn rewrite_yolo_class_id_impl(content: &str, new_class_id: u32) -> String {
    let mut out_lines: Vec<String> = Vec::new();
    for raw_line in content.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let Some(first) = parts.next() {
            if first.parse::<u32>().is_ok() {
                let rest: Vec<&str> = parts.collect();
                if !rest.is_empty() {
                    out_lines.push(format!("{} {}", new_class_id, rest.join(" ")));
                    continue;
                }
            }
        }
        out_lines.push(trimmed.to_string());
    }
    if out_lines.is_empty() {
        String::new()
    } else {
        format!("{}\n", out_lines.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_empty_single_and_multiclass_labels() {
        let empty = parse_yolo_label_impl("   \n\n");
        assert!(empty.is_empty);
        assert_eq!(empty.box_count, 0);
        assert!(!empty.is_multiclass);

        let multi = parse_yolo_label_impl("0 0.5 0.5 0.2 0.2\n2 0.1 0.2 0.3 0.4\n0 0.3 0.3 0.1 0.1");
        assert!(!multi.is_empty);
        assert_eq!(multi.box_count, 3);
        assert_eq!(multi.class_ids, vec![0, 2]);
        assert!(multi.is_multiclass);
        assert_eq!(multi.malformed_lines, 0);
    }

    #[test]
    fn rewrites_class_id_preserving_bboxes() {
        let input = "0 0.500 0.500 0.200 0.300\n0 0.100 0.200 0.150 0.150\n";
        let updated = rewrite_yolo_class_id_impl(input, 3);
        assert_eq!(
            updated,
            "3 0.500 0.500 0.200 0.300\n3 0.100 0.200 0.150 0.150\n"
        );
    }
}
