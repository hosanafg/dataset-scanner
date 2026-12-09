use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Distância de Hamming entre dois hashes perceptuais de 64 bits.
#[inline]
pub fn hamming_distance_u64(a: u64, b: u64) -> u32 {
    (a ^ b).count_ones()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HashEntry {
    pub id: String,
    pub dhash_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub representative_id: String,
    pub member_ids: Vec<String>,
    pub max_distance: u32,
}

struct BkNode {
    hash: u64,
    indices: Vec<usize>,
    children: Vec<(u32, usize)>,
}

/// BK-Tree compacto para busca rápida de imagens visualmente duplicadas em até 80k itens.
pub struct BkTree {
    nodes: Vec<BkNode>,
}

impl BkTree {
    pub fn with_capacity(cap: usize) -> Self {
        Self {
            nodes: Vec::with_capacity(cap),
        }
    }

    pub fn insert(&mut self, hash: u64, item_idx: usize) {
        if self.nodes.is_empty() {
            self.nodes.push(BkNode {
                hash,
                indices: vec![item_idx],
                children: Vec::new(),
            });
            return;
        }

        let mut curr = 0usize;
        loop {
            let d = hamming_distance_u64(self.nodes[curr].hash, hash);
            if d == 0 {
                self.nodes[curr].indices.push(item_idx);
                return;
            }

            if let Some(&(_, next_idx)) = self.nodes[curr].children.iter().find(|&&(dist, _)| dist == d) {
                curr = next_idx;
            } else {
                let new_idx = self.nodes.len();
                self.nodes.push(BkNode {
                    hash,
                    indices: vec![item_idx],
                    children: Vec::new(),
                });
                self.nodes[curr].children.push((d, new_idx));
                return;
            }
        }
    }

    pub fn query(
        &self,
        hash: u64,
        max_dist: u32,
        stack: &mut Vec<usize>,
        out: &mut Vec<(usize, u32)>,
    ) {
        if self.nodes.is_empty() {
            return;
        }
        stack.clear();
        stack.push(0);
        while let Some(node_idx) = stack.pop() {
            let node = &self.nodes[node_idx];
            let d = hamming_distance_u64(node.hash, hash);
            if d <= max_dist {
                for &idx in &node.indices {
                    out.push((idx, d));
                }
            }
            let min_d = d.saturating_sub(max_dist);
            let max_d = d.saturating_add(max_dist);
            for &(edge_d, child_idx) in &node.children {
                if edge_d >= min_d && edge_d <= max_d {
                    stack.push(child_idx);
                }
            }
        }
    }
}

struct UnionFind {
    parent: Vec<usize>,
    size: Vec<u32>,
}

impl UnionFind {
    fn new(n: usize) -> Self {
        Self {
            parent: (0..n).collect(),
            size: vec![1; n],
        }
    }

    fn find(&mut self, mut x: usize) -> usize {
        while self.parent[x] != x {
            self.parent[x] = self.parent[self.parent[x]];
            x = self.parent[x];
        }
        x
    }

    fn union(&mut self, a: usize, b: usize) {
        let mut ra = self.find(a);
        let mut rb = self.find(b);
        if ra != rb {
            if self.size[ra] < self.size[rb] {
                std::mem::swap(&mut ra, &mut rb);
            }
            self.parent[rb] = ra;
            self.size[ra] = self.size[ra].saturating_add(self.size[rb]);
        }
    }
}

/// Agrupa imagens idênticas ou visualmente duplicadas (distância de Hamming <= max_distance).
pub fn find_duplicate_groups_impl(entries: &[HashEntry], max_distance: u32) -> Vec<DuplicateGroup> {
    let mut parsed: Vec<(usize, u64)> = Vec::with_capacity(entries.len());
    for (i, entry) in entries.iter().enumerate() {
        if let Ok(h) = u64::from_str_radix(entry.dhash_hex.trim(), 16) {
            parsed.push((i, h));
        }
    }

    let n = parsed.len();
    if n < 2 {
        return Vec::new();
    }

    let mut tree = BkTree::with_capacity(n);
    let mut uf = UnionFind::new(n);
    let mut stack: Vec<usize> = Vec::with_capacity(256);
    let mut matches: Vec<(usize, u32)> = Vec::with_capacity(32);

    for (local_idx, &(_, hash)) in parsed.iter().enumerate() {
        matches.clear();
        tree.query(hash, max_distance, &mut stack, &mut matches);
        for &(other_local_idx, _) in &matches {
            uf.union(local_idx, other_local_idx);
        }
        tree.insert(hash, local_idx);
    }

    // Só aloca clusters para raízes com 2+ membros (evita 70k+ alocações de singletons em 80k imagens)
    let mut clusters: HashMap<usize, Vec<usize>> = HashMap::new();
    for local_idx in 0..n {
        let root = uf.find(local_idx);
        if uf.size[root] > 1 {
            clusters.entry(root).or_default().push(local_idx);
        }
    }

    let mut groups: Vec<DuplicateGroup> = Vec::new();
    for (_, members) in clusters {
        if members.len() > 1 {
            let mut max_d = 0u32;
            let rep_hash = parsed[members[0]].1;
            let mut member_ids = Vec::with_capacity(members.len());
            for &m in &members {
                let (orig_idx, h) = parsed[m];
                let d = hamming_distance_u64(rep_hash, h);
                if d > max_d {
                    max_d = d;
                }
                member_ids.push(entries[orig_idx].id.clone());
            }
            let representative_id = member_ids[0].clone();
            groups.push(DuplicateGroup {
                representative_id,
                member_ids,
                max_distance: max_d,
            });
        }
    }

    groups.sort_by(|a, b| a.representative_id.cmp(&b.representative_id));
    groups
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_exact_and_near_duplicates() {
        let entries = vec![
            HashEntry { id: "img_1.jpg".into(), dhash_hex: "00000000000000ff".into() },
            HashEntry { id: "img_2.jpg".into(), dhash_hex: "00000000000000fe".into() }, // dist 1
            HashEntry { id: "img_3.jpg".into(), dhash_hex: "ffffffff00000000".into() }, // far
        ];

        let groups = find_duplicate_groups_impl(&entries, 4);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].member_ids, vec!["img_1.jpg", "img_2.jpg"]);
        assert_eq!(groups[0].max_distance, 1);
    }
}
