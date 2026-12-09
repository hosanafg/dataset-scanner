use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoldoutItem {
    pub id: String,
    /// ID de classe primária para estratificação (-1 se sem classe/unlabeled).
    pub class_id: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoldoutSplitResult {
    pub train: Vec<String>,
    pub val: Vec<String>,
    pub test: Vec<String>,
}

/// PRNG determinístico leve (SplitMix64) sem dependências JS externas.
struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        Self {
            state: if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed },
        }
    }

    #[inline]
    fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = (self.next_u64() as usize) % (i + 1);
            slice.swap(i, j);
        }
    }
}

/// Calcula quantidades inteiras exatas (train, val, test) somando `total` pelo método do maior resto.
fn allocate_counts(total: usize, train_pct: f64, val_pct: f64, test_pct: f64) -> (usize, usize, usize) {
    if total == 0 {
        return (0, 0, 0);
    }

    let exact = [
        (total as f64) * (train_pct / 100.0),
        (total as f64) * (val_pct / 100.0),
        (total as f64) * (test_pct / 100.0),
    ];

    let mut counts = [
        exact[0].floor() as usize,
        exact[1].floor() as usize,
        exact[2].floor() as usize,
    ];

    let assigned: usize = counts.iter().sum();
    let mut remainder = total.saturating_sub(assigned);

    let mut fracs: [(usize, f64); 3] = [
        (0, exact[0] - (counts[0] as f64)),
        (1, exact[1] - (counts[1] as f64)),
        (2, exact[2] - (counts[2] as f64)),
    ];

    // Ordena por maior resto; em empate, prioriza train -> val -> test
    fracs.sort_by(|a, b| {
        b.1.partial_cmp(&a.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.0.cmp(&b.0))
    });

    for (idx, _) in fracs {
        if remainder == 0 {
            break;
        }
        counts[idx] += 1;
        remainder -= 1;
    }

    (counts[0], counts[1], counts[2])
}

/// Calcula o particionamento Holdout estratificado por classe ou aleatório pela raiz (RF04/RF05/CA-15).
pub fn compute_holdout_split_impl(
    items: &[HoldoutItem],
    stratified: bool,
    train_pct: f64,
    val_pct: f64,
    test_pct: f64,
    seed: u64,
) -> Result<HoldoutSplitResult, String> {
    if train_pct < 0.0 || val_pct < 0.0 || test_pct < 0.0 {
        return Err("As porcentagens do split não podem ser negativas.".to_string());
    }

    let sum = train_pct + val_pct + test_pct;
    if (sum - 100.0).abs() > 1e-6 {
        return Err(format!(
            "As porcentagens do split devem somar exatamente 100% (atual: {:.2}%).",
            sum
        ));
    }

    let mut rng = SplitMix64::new(seed);
    let est_train = ((items.len() as f64) * (train_pct / 100.0)).ceil() as usize;
    let est_val = ((items.len() as f64) * (val_pct / 100.0)).ceil() as usize;
    let est_test = ((items.len() as f64) * (test_pct / 100.0)).ceil() as usize;
    let mut train = Vec::with_capacity(est_train);
    let mut val = Vec::with_capacity(est_val);
    let mut test = Vec::with_capacity(est_test);

    if !stratified {
        let mut ids: Vec<String> = items.iter().map(|it| it.id.clone()).collect();
        rng.shuffle(&mut ids);
        let (n_train, n_val, _n_test) = allocate_counts(ids.len(), train_pct, val_pct, test_pct);
        train.extend(ids.drain(0..n_train));
        val.extend(ids.drain(0..n_val));
        test.extend(ids);
    } else {
        let mut by_class: BTreeMap<i32, Vec<String>> = BTreeMap::new();
        for item in items {
            by_class.entry(item.class_id).or_default().push(item.id.clone());
        }

        for (_, mut class_ids) in by_class {
            rng.shuffle(&mut class_ids);
            let (n_train, n_val, _n_test) =
                allocate_counts(class_ids.len(), train_pct, val_pct, test_pct);
            train.extend(class_ids.drain(0..n_train));
            val.extend(class_ids.drain(0..n_val));
            test.extend(class_ids);
        }
    }

    Ok(HoldoutSplitResult { train, val, test })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_stratified_split_ca15() {
        // CA-15: 100 imagens de uma classe com 80/10/10 -> 80 train, 10 val, 10 test
        let mut items = Vec::new();
        for i in 0..100 {
            items.push(HoldoutItem {
                id: format!("c0_img_{}.jpg", i),
                class_id: 0,
            });
        }
        for i in 0..100 {
            items.push(HoldoutItem {
                id: format!("c1_img_{}.jpg", i),
                class_id: 1,
            });
        }

        let res = compute_holdout_split_impl(&items, true, 80.0, 10.0, 10.0, 42).unwrap();
        assert_eq!(res.train.len(), 160);
        assert_eq!(res.val.len(), 20);
        assert_eq!(res.test.len(), 20);

        let c0_train = res.train.iter().filter(|s| s.starts_with("c0_")).count();
        let c0_val = res.val.iter().filter(|s| s.starts_with("c0_")).count();
        let c0_test = res.test.iter().filter(|s| s.starts_with("c0_")).count();
        assert_eq!((c0_train, c0_val, c0_test), (80, 10, 10));
    }

    #[test]
    fn exact_70_15_15_split() {
        let items: Vec<HoldoutItem> = (0..100)
            .map(|i| HoldoutItem {
                id: format!("img_{}.jpg", i),
                class_id: 0,
            })
            .collect();

        let res = compute_holdout_split_impl(&items, true, 70.0, 15.0, 15.0, 7).unwrap();
        assert_eq!((res.train.len(), res.val.len(), res.test.len()), (70, 15, 15));
    }

    #[test]
    fn rejects_invalid_percentages() {
        let res = compute_holdout_split_impl(&[], true, 75.0, 15.0, 15.0, 1);
        assert!(res.is_err());
    }
}
