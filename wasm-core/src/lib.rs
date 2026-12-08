pub mod bktree;
pub mod holdout;
pub mod image_audit;
pub mod yolo;

use wasm_bindgen::prelude::*;

/// Valida cabeçalho binário (magic bytes) e dimensões da imagem (RF08).
#[wasm_bindgen]
pub fn validate_image_header(bytes: &[u8]) -> Result<JsValue, JsValue> {
    let result = image_audit::validate_image_header_impl(bytes);
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Calcula o dHash perceptual de 64 bits em formato hexadecimal de 16 caracteres (RF10).
#[wasm_bindgen]
pub fn compute_dhash(bytes: &[u8]) -> Result<String, JsValue> {
    let hash = image_audit::compute_dhash_impl(bytes).map_err(|e| JsValue::from_str(&e))?;
    Ok(format!("{:016x}", hash))
}

/// Auditoria combinada (cabeçalho + dHash opcional) em passagem única sobre o buffer.
#[wasm_bindgen]
pub fn audit_image_bytes(bytes: &[u8], compute_hash: bool) -> Result<JsValue, JsValue> {
    let result = image_audit::audit_image_bytes_impl(bytes, compute_hash);
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Calcula distância de Hamming entre dois hashes hexadecimais de 64 bits.
#[wasm_bindgen]
pub fn hamming_distance_hex(a_hex: &str, b_hex: &str) -> Result<u32, JsValue> {
    let a = u64::from_str_radix(a_hex.trim(), 16)
        .map_err(|e| JsValue::from_str(&format!("Hash A inválido: {}", e)))?;
    let b = u64::from_str_radix(b_hex.trim(), 16)
        .map_err(|e| JsValue::from_str(&format!("Hash B inválido: {}", e)))?;
    Ok(bktree::hamming_distance_u64(a, b))
}

/// Agrupa imagens duplicadas/similares via BK-Tree + Union-Find (RF10).
#[wasm_bindgen]
pub fn find_duplicate_groups(entries: JsValue, max_distance: u32) -> Result<JsValue, JsValue> {
    let parsed: Vec<bktree::HashEntry> = serde_wasm_bindgen::from_value(entries)
        .map_err(|e| JsValue::from_str(&format!("Entrada inválida: {}", e)))?;
    let groups = bktree::find_duplicate_groups_impl(&parsed, max_distance);
    serde_wasm_bindgen::to_value(&groups).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Faz parsing de uma label `.txt` YOLO (RF02 / RF09 / RF10).
#[wasm_bindgen]
pub fn parse_yolo_label(content: &str) -> Result<JsValue, JsValue> {
    let summary = yolo::parse_yolo_label_impl(content);
    serde_wasm_bindgen::to_value(&summary).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Reescreve o ID da classe no início de todas as linhas de um `.txt` YOLO (RF12 / CA-13).
#[wasm_bindgen]
pub fn rewrite_yolo_class_id(content: &str, new_class_id: u32) -> String {
    yolo::rewrite_yolo_class_id_impl(content, new_class_id)
}

/// Calcula o particionamento Holdout estratificado ou aleatório (RF04 / RF05 / CA-15).
#[wasm_bindgen]
pub fn compute_holdout_split(
    items: JsValue,
    stratified: bool,
    train_pct: f64,
    val_pct: f64,
    test_pct: f64,
    seed: u32,
) -> Result<JsValue, JsValue> {
    let parsed: Vec<holdout::HoldoutItem> = serde_wasm_bindgen::from_value(items)
        .map_err(|e| JsValue::from_str(&format!("Itens inválidos: {}", e)))?;
    let result = holdout::compute_holdout_split_impl(
        &parsed,
        stratified,
        train_pct,
        val_pct,
        test_pct,
        seed as u64,
    )
    .map_err(|e| JsValue::from_str(&e))?;
    serde_wasm_bindgen::to_value(&result).map_err(|e| JsValue::from_str(&e.to_string()))
}
