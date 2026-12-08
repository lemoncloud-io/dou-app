use std::sync::mpsc;
use std::time::Duration;

use tauri::{Runtime, Webview};

const WAIT: Duration = Duration::from_secs(15);
const PNG_MAGIC: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

#[cfg(target_os = "macos")]
mod mac;
#[cfg(windows)]
mod win;

pub fn is_png(bytes: &[u8]) -> bool {
    bytes.starts_with(&PNG_MAGIC)
}

pub fn png_of<R: Runtime>(view: &Webview<R>) -> Result<Vec<u8>, String> {
    let (tx, rx) = mpsc::channel::<Result<Vec<u8>, String>>();
    view.with_webview(move |webview| {
        #[cfg(target_os = "macos")]
        mac::snapshot(&webview, tx);
        #[cfg(windows)]
        win::snapshot(&webview, tx);
        #[cfg(not(any(target_os = "macos", windows)))]
        {
            let _ = (
                &webview,
                tx.send(Err("screenshots are not supported here".into())),
            );
        }
    })
    .map_err(|e| e.to_string())?;
    let png = rx
        .recv_timeout(WAIT)
        .map_err(|_| "the webview did not answer in time".to_string())??;
    if is_png(&png) {
        Ok(png)
    } else {
        Err("the webview returned something that is not a PNG".to_string())
    }
}

pub struct Placement {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

struct Rgba {
    width: u32,
    height: u32,
    pixels: Vec<u8>,
}

fn decode(bytes: &[u8]) -> Result<Rgba, String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let size = reader
        .output_buffer_size()
        .ok_or("the image is too large")?;
    let mut buffer = vec![0; size];
    let info = reader.next_frame(&mut buffer).map_err(|e| e.to_string())?;
    let channels = info.color_type.samples();
    let pixels = buffer[..info.buffer_size()]
        .chunks_exact(channels)
        .flat_map(|px| match channels {
            1 => [px[0], px[0], px[0], 255],
            2 => [px[0], px[0], px[0], px[1]],
            3 => [px[0], px[1], px[2], 255],
            _ => [px[0], px[1], px[2], px[3]],
        })
        .collect();
    Ok(Rgba {
        width: info.width,
        height: info.height,
        pixels,
    })
}

fn encode(image: &Rgba) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, image.width, image.height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    writer
        .write_image_data(&image.pixels)
        .map_err(|e| e.to_string())?;
    writer.finish().map_err(|e| e.to_string())?;
    Ok(out)
}

pub const COVER: [u8; 4] = [24, 24, 27, 255];

fn cover(canvas: &mut Rgba, area: &Placement) {
    let right = area.x.saturating_add(area.width).min(canvas.width);
    let bottom = area.y.saturating_add(area.height).min(canvas.height);
    for y in area.y..bottom {
        for x in area.x..right {
            let to = (y as usize * canvas.width as usize + x as usize) * 4;
            canvas.pixels[to..to + 4].copy_from_slice(&COVER);
        }
    }
}

pub fn overlay(
    base: &[u8],
    top: &[u8],
    place: &Placement,
    covers: &[Placement],
) -> Result<Vec<u8>, String> {
    let mut canvas = decode(base)?;
    for area in covers {
        cover(&mut canvas, area);
    }
    let top = decode(top)?;
    if top.width == 0 || top.height == 0 {
        return encode(&canvas);
    }
    let right = place.x.saturating_add(place.width).min(canvas.width);
    let bottom = place.y.saturating_add(place.height).min(canvas.height);
    for y in place.y..bottom {
        let source_y = (u64::from(y - place.y) * u64::from(top.height)
            / u64::from(place.height.max(1))) as usize;
        for x in place.x..right {
            let source_x = (u64::from(x - place.x) * u64::from(top.width)
                / u64::from(place.width.max(1))) as usize;
            let from = (source_y.min(top.height as usize - 1) * top.width as usize
                + source_x.min(top.width as usize - 1))
                * 4;
            let to = (y as usize * canvas.width as usize + x as usize) * 4;
            canvas.pixels[to..to + 4].copy_from_slice(&top.pixels[from..from + 4]);
        }
    }
    encode(&canvas)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid(width: u32, height: u32, rgba: [u8; 4]) -> Vec<u8> {
        encode(&Rgba {
            width,
            height,
            pixels: rgba.repeat((width * height) as usize),
        })
        .expect("png")
    }

    fn pixel(png: &[u8], x: u32, y: u32) -> [u8; 4] {
        let image = decode(png).expect("decode");
        let at = ((y * image.width + x) * 4) as usize;
        image.pixels[at..at + 4].try_into().expect("pixel")
    }

    #[test]
    fn the_top_image_lands_scaled_in_its_place() {
        let base = solid(8, 8, [0, 0, 0, 255]);
        let top = solid(2, 2, [255, 0, 0, 255]);
        let out = overlay(
            &base,
            &top,
            &Placement {
                x: 2,
                y: 4,
                width: 4,
                height: 3,
            },
            &[],
        )
        .expect("overlay");
        assert!(is_png(&out));
        assert_eq!(decode(&out).expect("decode").width, 8);
        assert_eq!(pixel(&out, 2, 4), [255, 0, 0, 255]);
        assert_eq!(pixel(&out, 5, 6), [255, 0, 0, 255]);
        assert_eq!(pixel(&out, 1, 4), [0, 0, 0, 255]);
        assert_eq!(pixel(&out, 6, 6), [0, 0, 0, 255]);
        assert_eq!(pixel(&out, 2, 7), [0, 0, 0, 255]);
    }

    #[test]
    fn a_place_past_the_edge_is_clipped() {
        let base = solid(4, 4, [0, 0, 0, 255]);
        let top = solid(4, 4, [0, 0, 255, 255]);
        let out = overlay(
            &base,
            &top,
            &Placement {
                x: 3,
                y: 3,
                width: 4,
                height: 4,
            },
            &[],
        )
        .expect("overlay");
        assert_eq!(pixel(&out, 3, 3), [0, 0, 255, 255]);
        assert_eq!(pixel(&out, 2, 2), [0, 0, 0, 255]);
    }

    #[test]
    fn covered_areas_are_filled_under_the_page() {
        let base = solid(6, 6, [255, 255, 255, 255]);
        let top = solid(1, 1, [255, 0, 0, 255]);
        let out = overlay(
            &base,
            &top,
            &Placement {
                x: 0,
                y: 0,
                width: 2,
                height: 2,
            },
            &[Placement {
                x: 1,
                y: 1,
                width: 4,
                height: 9,
            }],
        )
        .expect("overlay");
        assert_eq!(pixel(&out, 1, 1), [255, 0, 0, 255]);
        assert_eq!(pixel(&out, 3, 5), COVER);
        assert_eq!(pixel(&out, 5, 5), [255, 255, 255, 255]);
    }

    #[test]
    fn rgb_images_are_read_as_opaque() {
        let mut out = Vec::new();
        let mut encoder = png::Encoder::new(&mut out, 1, 1);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().expect("header");
        writer.write_image_data(&[1, 2, 3]).expect("data");
        writer.finish().expect("finish");
        assert_eq!(pixel(&out, 0, 0), [1, 2, 3, 255]);
    }

    #[test]
    fn only_png_bytes_pass_the_magic_check() {
        assert!(is_png(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0]));
        assert!(!is_png(b"GIF89a"));
        assert!(!is_png(&[]));
    }
}
