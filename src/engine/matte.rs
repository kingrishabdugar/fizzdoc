//! Turns the model's low-resolution mask into a clean, full-resolution cut-out.
//!
//! The model sees the photo at 512x512, so its mask is soft and blocky at the edges. Two classic,
//! fast filters fix that at any resolution while keeping memory to a few small working images:
//!
//! 1. Fast guided filter (He & Sun, 2015): fits the mask to the photo's own edges, so hair and fur
//!    follow the real strands. The fit is computed on a reduced copy and applied to every pixel.
//! 2. Blur-fusion foreground estimation (Germer et al., 2021): edge pixels are a mix of subject and
//!    old background; this estimates the subject's true colour so no halo of the old background
//!    shows on a new one. Also computed small, then added to the full-size photo as a correction.
//!
//! Compiled to matte.wasm by `npm run build:matte`; matte.ts calls it. tests/matte-reference.ts is the
//! same maths in plain TypeScript, and the tests check that both give the same picture.
//!
//! Each photo gets a fresh instance, so memory is never freed by hand: it goes away with the instance.

/// What one photo needs. JavaScript fills `small`, `mask` and `strip` through their pointers.
#[derive(Default)]
pub struct Matte {
    w: usize,
    h: usize,
    /// The reduced photo, RGBA.
    small: Vec<u8>,
    /// The model's 0-1 mask, already at the small photo's size.
    mask: Vec<f32>,
    /// Per small pixel: the four fit coefficients, then the red, green and blue corrections.
    fields: Vec<[f32; 8]>,
    /// Some rows of the full-size photo, RGBA, cut out in place.
    strip: Vec<u8>,
}

#[no_mangle]
pub extern "C" fn create(w: usize, h: usize, strip: usize) -> *mut Matte {
    Box::into_raw(Box::new(Matte { w, h, small: vec![0; w * h * 4], mask: vec![0.0; w * h], fields: vec![], strip: vec![0; strip] }))
}
#[no_mangle]
pub extern "C" fn small(m: &mut Matte) -> *mut u8 {
    m.small.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn mask(m: &mut Matte) -> *mut f32 {
    m.mask.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn strip(m: &mut Matte) -> *mut u8 {
    m.strip.as_mut_ptr()
}

/// Mean over a (2r+1)x(2r+1) window, clamped at the image edges.
fn blur(src: &[f32], w: usize, h: usize, r: usize) -> Vec<f32> {
    let count = |at: usize, size: usize| ((at + r).min(size - 1) - at.saturating_sub(r) + 1) as f64;
    let mut rows = vec![0f32; w * h];
    for (src, out) in src.chunks_exact(w).zip(rows.chunks_exact_mut(w)) {
        let mut sum: f64 = src[..=r.min(w - 1)].iter().map(|&v| v as f64).sum();
        for x in 0..w {
            out[x] = (sum / count(x, w)) as f32;
            if x + r + 1 < w {
                sum += src[x + r + 1] as f64;
            }
            if x >= r {
                sum -= src[x - r] as f64;
            }
        }
    }
    // Columns: running sums for a whole row at a time, which reads memory in order.
    let mut sums = vec![0f64; w];
    let add = |sums: &mut [f64], y: usize, sign: f64| {
        for (sum, v) in sums.iter_mut().zip(&rows[y * w..(y + 1) * w]) {
            *sum += sign * *v as f64;
        }
    };
    for y in 0..=r.min(h - 1) {
        add(&mut sums, y, 1.0);
    }
    let mut out = vec![0f32; w * h];
    for (y, out) in out.chunks_exact_mut(w).enumerate() {
        let share = 1.0 / count(y, h);
        for (out, sum) in out.iter_mut().zip(&sums) {
            *out = (sum * share) as f32;
        }
        if y + r + 1 < h {
            add(&mut sums, y + r + 1, 1.0);
        }
        if y >= r {
            add(&mut sums, y - r, -1.0);
        }
    }
    out
}

fn product(a: &[f32], b: &[f32]) -> Vec<f32> {
    a.iter().zip(b).map(|(a, b)| a * b).collect()
}

/// Colour guided filter of `p` by the photo: smoothed a0, a1, a2, b, so that alpha ≈ a0·R + a1·G + a2·B + b.
fn guided_fit(photo: &[Vec<f32>; 3], p: &[f32], w: usize, h: usize, radius: usize, eps: f64) -> [Vec<f32>; 4] {
    let blur = |a: &[f32]| blur(a, w, h, radius);
    let [r, g, b] = photo;
    let mean = [blur(r), blur(g), blur(b), blur(p)];
    let with_p = [blur(&product(r, p)), blur(&product(g, p)), blur(&product(b, p))];
    let squares = [blur(&product(r, r)), blur(&product(r, g)), blur(&product(r, b)), blur(&product(g, g)), blur(&product(g, b)), blur(&product(b, b))];
    let mut fit: [Vec<f32>; 4] = std::array::from_fn(|_| vec![0.0; w * h]);
    for i in 0..w * h {
        let [r, g, b, q] = [0, 1, 2, 3].map(|c: usize| mean[c][i] as f64);
        let [cov_r, cov_g, cov_b] = [(0, r), (1, g), (2, b)].map(|(c, m): (usize, f64)| with_p[c][i] as f64 - m * q);
        // Covariance of the colours in the window, plus eps on the diagonal; solved by its inverse.
        let s = |k: usize| squares[k][i] as f64;
        let (s11, s12, s13) = (s(0) - r * r + eps, s(1) - r * g, s(2) - r * b);
        let (s22, s23, s33) = (s(3) - g * g + eps, s(4) - g * b, s(5) - b * b + eps);
        let (i11, i12, i13) = (s22 * s33 - s23 * s23, s13 * s23 - s12 * s33, s12 * s23 - s13 * s22);
        let (i22, i23, i33) = (s11 * s33 - s13 * s13, s12 * s13 - s11 * s23, s11 * s22 - s12 * s12);
        let det = s11 * i11 + s12 * i12 + s13 * i13;
        let x0 = (i11 * cov_r + i12 * cov_g + i13 * cov_b) / det;
        let x1 = (i12 * cov_r + i22 * cov_g + i23 * cov_b) / det;
        let x2 = (i13 * cov_r + i23 * cov_g + i33 * cov_b) / det;
        fit[0][i] = x0 as f32;
        fit[1][i] = x1 as f32;
        fit[2][i] = x2 as f32;
        fit[3][i] = (q - x0 * r - x1 * g - x2 * b) as f32;
    }
    fit.map(|a| blur(&a))
}

/// True subject colour behind semi-transparent edge pixels, one channel (blur fusion, two passes).
fn estimate_foreground(photo: &[f32], alpha: &[f32], inverse: &[f32], blur_alpha: &[f32], blur_inverse: &[f32], w: usize, h: usize, radius: usize) -> Vec<f32> {
    let mut front = photo.to_vec();
    let mut back = photo.to_vec();
    for _ in 0..2 {
        let blur_front = blur(&product(&front, alpha), w, h, radius);
        let blur_back = blur(&product(&back, inverse), w, h, radius);
        for i in 0..w * h {
            let f = blur_front[i] / (blur_alpha[i] + 1e-5);
            let b = blur_back[i] / (blur_inverse[i] + 1e-5);
            let a = alpha[i];
            front[i] = (f + a * (photo[i] - a * f - (1.0 - a) * b)).clamp(0.0, 1.0);
            back[i] = b;
        }
    }
    front
}

/// Everything that happens on the small copy. `scale` is how much bigger it is than the model's view.
#[no_mangle]
pub extern "C" fn prepare(m: &mut Matte, scale: f64) {
    let (w, h) = (m.w, m.h);
    let photo: [Vec<f32>; 3] = std::array::from_fn(|c| m.small.chunks_exact(4).map(|p| p[c] as f32 / 255.0).collect());
    // Twice the contrast around 0.5: firms solid edges up, while fine strands of hair keep their
    // in-between values. (Tested on portraits: 2 kept flyaway hairs, 3 started to lose them.)
    let firm: Vec<f32> = m.mask.iter().map(|v| ((v - 0.5) * 2.0 + 0.5).clamp(0.0, 1.0)).collect();
    // Window sizes grow with the scale.
    let fit = guided_fit(&photo, &firm, w, h, (1.5 * scale).round().max(1.0) as usize, 1e-5);
    let radius = (2.0 * scale).round().max(2.0) as usize;
    let alpha: Vec<f32> = (0..w * h).map(|i| (fit[0][i] * photo[0][i] + fit[1][i] * photo[1][i] + fit[2][i] * photo[2][i] + fit[3][i]).clamp(0.0, 1.0)).collect();
    let inverse: Vec<f32> = alpha.iter().map(|a| 1.0 - a).collect();
    let (blur_alpha, blur_inverse) = (blur(&alpha, w, h, radius), blur(&inverse, w, h, radius));
    m.fields = (0..w * h).map(|i| [fit[0][i], fit[1][i], fit[2][i], fit[3][i], 0.0, 0.0, 0.0, 0.0]).collect();
    for (c, photo) in photo.iter().enumerate() {
        let front = estimate_foreground(photo, &alpha, &inverse, &blur_alpha, &blur_inverse, w, h, radius);
        for i in 0..w * h {
            m.fields[i][4 + c] = front[i] - photo[i];
        }
    }
}

/// Where full-size pixel `at` falls between two small ones, with pixel centres aligned as canvas scaling does.
fn between(at: usize, full: usize, small: usize) -> (usize, usize, f32) {
    let f = ((at as f64 + 0.5) * small as f64 / full as f64 - 0.5).clamp(0.0, (small - 1) as f64);
    let first = f as usize;
    (first, (first + 1).min(small - 1), (f - first as f64) as f32)
}

fn mix(a: &[f32; 8], b: &[f32; 8], t: f32) -> [f32; 8] {
    std::array::from_fn(|c| a[c] + (b[c] - a[c]) * t)
}

/// Cuts out the strip's `rows` rows, which start at row `top` of the full-size photo (`width` x `height`).
#[no_mangle]
pub extern "C" fn apply(m: &mut Matte, width: usize, height: usize, top: usize, rows: usize) {
    let (w, h) = (m.w, m.h);
    let columns: Vec<_> = (0..width).map(|x| between(x, width, w)).collect();
    let mut row = vec![[0f32; 8]; w];
    for (y, pixels) in m.strip.chunks_exact_mut(width * 4).take(rows).enumerate() {
        let (y0, y1, t) = between(top + y, height, h);
        for (x, out) in row.iter_mut().enumerate() {
            *out = mix(&m.fields[y0 * w + x], &m.fields[y1 * w + x], t);
        }
        for (pixel, &(x0, x1, t)) in pixels.chunks_exact_mut(4).zip(&columns) {
            let field = mix(&row[x0], &row[x1], t);
            let color: [f32; 3] = std::array::from_fn(|c| pixel[c] as f32 / 255.0);
            let alpha = (field[0] * color[0] + field[1] * color[1] + field[2] * color[2] + field[3]).clamp(0.0, 1.0);
            pixel[3] = (alpha * 255.0 + 0.5) as u8;
            // Edge pixels only: shift the colour by the correction. (`as u8` stops at 0 and 255.)
            if alpha > 0.0 && alpha < 0.996 {
                for c in 0..3 {
                    pixel[c] = ((color[c] + field[4 + c]) * 255.0 + 0.5) as u8;
                }
            }
        }
    }
}
