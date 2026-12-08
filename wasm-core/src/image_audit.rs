use image::imageops::FilterType;
use image::{ImageFormat, ImageReader};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageValidationResult {
    pub valid: bool,
    pub format: Option<String>,
    pub width: u32,
    pub height: u32,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageAuditResult {
    pub valid: bool,
    pub format: Option<String>,
    pub width: u32,
    pub height: u32,
    pub dhash_hex: Option<String>,
    pub error: Option<String>,
}

fn format_name(fmt: ImageFormat) -> String {
    match fmt {
        ImageFormat::Jpeg => "jpeg".to_string(),
        ImageFormat::Png => "png".to_string(),
        ImageFormat::Bmp => "bmp".to_string(),
        ImageFormat::WebP => "webp".to_string(),
        other => format!("{:?}", other).to_lowercase(),
    }
}

/// Valida cabeçalho (magic bytes) e dimensões da imagem sem decodificar todos os pixels (RF08).
pub fn validate_image_header_impl(bytes: &[u8]) -> ImageValidationResult {
    if bytes.is_empty() {
        return ImageValidationResult {
            valid: false,
            format: None,
            width: 0,
            height: 0,
            error: Some("Arquivo vazio (0 bytes)".to_string()),
        };
    }

    let fmt = match image::guess_format(bytes) {
        Ok(f) => f,
        Err(e) => {
            return ImageValidationResult {
                valid: false,
                format: None,
                width: 0,
                height: 0,
                error: Some(format!("Cabeçalho de imagem inválido: {}", e)),
            };
        }
    };

    let reader = ImageReader::with_format(Cursor::new(bytes), fmt);
    match reader.into_dimensions() {
        Ok((w, h)) if w > 0 && h > 0 => ImageValidationResult {
            valid: true,
            format: Some(format_name(fmt)),
            width: w,
            height: h,
            error: None,
        },
        Ok(_) => ImageValidationResult {
            valid: false,
            format: Some(format_name(fmt)),
            width: 0,
            height: 0,
            error: Some("Dimensões inválidas (0x0)".to_string()),
        },
        Err(e) => ImageValidationResult {
            valid: false,
            format: Some(format_name(fmt)),
            width: 0,
            height: 0,
            error: Some(format!("Cabeçalho corrompido: {}", e)),
        },
    }
}

/// Calcula dHash perceptual de 64 bits (grade 9x8 em escala de cinza) para detecção de duplicidade (RF10).
pub fn compute_dhash_impl(bytes: &[u8]) -> Result<u64, String> {
    if bytes.is_empty() {
        return Err("Arquivo vazio (0 bytes)".to_string());
    }

    let img = image::load_from_memory(bytes)
        .map_err(|e| format!("Falha ao decodificar imagem: {}", e))?;

    let gray = img.grayscale();
    let resized = image::imageops::resize(&gray.to_luma8(), 9, 8, FilterType::Triangle);

    let mut hash: u64 = 0;
    for y in 0..8u32 {
        for x in 0..8u32 {
            let left = resized.get_pixel(x, y)[0];
            let right = resized.get_pixel(x + 1, y)[0];
            if left > right {
                hash |= 1u64 << (y * 8 + x);
            }
        }
    }

    Ok(hash)
}

/// Auditoria combinada (validação + dHash em passagem única sobre os bytes já em memória Wasm).
pub fn audit_image_bytes_impl(bytes: &[u8], compute_hash: bool) -> ImageAuditResult {
    let header = validate_image_header_impl(bytes);
    if !header.valid {
        return ImageAuditResult {
            valid: false,
            format: header.format,
            width: 0,
            height: 0,
            dhash_hex: None,
            error: header.error,
        };
    }

    if !compute_hash {
        return ImageAuditResult {
            valid: true,
            format: header.format,
            width: header.width,
            height: header.height,
            dhash_hex: None,
            error: None,
        };
    }

    match compute_dhash_impl(bytes) {
        Ok(hash) => ImageAuditResult {
            valid: true,
            format: header.format,
            width: header.width,
            height: header.height,
            dhash_hex: Some(format!("{:016x}", hash)),
            error: None,
        },
        Err(e) => ImageAuditResult {
            valid: false,
            format: header.format,
            width: header.width,
            height: header.height,
            dhash_hex: None,
            error: Some(e),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, Rgb};

    fn make_test_png(r: u8, g: u8, b: u8, gradient: bool) -> Vec<u8> {
        let img: ImageBuffer<Rgb<u8>, Vec<u8>> = ImageBuffer::from_fn(32, 32, |x, y| {
            if gradient {
                Rgb([
                    r.wrapping_add((x * 7) as u8),
                    g.wrapping_add((y * 5) as u8),
                    b,
                ])
            } else {
                Rgb([r, g, b])
            }
        });
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    #[test]
    fn rejects_empty_and_corrupted_images() {
        let empty = validate_image_header_impl(&[]);
        assert!(!empty.valid);

        let garbage = validate_image_header_impl(b"not an image at all");
        assert!(!garbage.valid);
    }

    #[test]
    fn validates_valid_png_and_computes_consistent_dhash() {
        let png1 = make_test_png(20, 40, 80, true);
        let png2 = make_test_png(20, 40, 80, true);

        let res = validate_image_header_impl(&png1);
        assert!(res.valid);
        assert_eq!(res.format.as_deref(), Some("png"));
        assert_eq!(res.width, 32);
        assert_eq!(res.height, 32);

        let h1 = compute_dhash_impl(&png1).unwrap();
        let h2 = compute_dhash_impl(&png2).unwrap();
        assert_eq!(h1, h2);
    }
}
