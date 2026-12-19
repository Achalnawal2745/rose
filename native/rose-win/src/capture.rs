use std::collections::HashMap;
use std::mem::ManuallyDrop;
use std::time::{Duration, Instant};

use windows::Graphics::Capture::{
    Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession,
};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Graphics::SizeInt32;
use windows::Win32::Foundation::{HGLOBAL, HMODULE, HWND, LPARAM, RECT};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::{
    D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAP_READ,
    D3D11_MAPPED_SUBRESOURCE, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Multithread, ID3D11Texture2D,
};
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
};
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_ContainerFormatJpeg, GUID_WICPixelFormat24bppBGR,
    IWICBitmapFrameEncode, IWICImagingFactory, WICBitmapEncoderNoCache,
};
use windows::Win32::System::Com::StructuredStorage::{CreateStreamOnHGlobal, IPropertyBag2, PROPBAG2};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, CoCreateInstance, STATFLAG_NONAME, STATSTG, STREAM_SEEK_SET,
};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::System::Variant::{
    VARIANT, VARIANT_0, VARIANT_0_0, VARIANT_0_0_0, VT_R4,
};
use windows::Win32::System::WinRT::Direct3D11::{
    CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess,
};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::UI::WindowsAndMessaging::MONITORINFOF_PRIMARY;
use windows::core::{BOOL, GUID, Interface, PWSTR, w};

use crate::protocol::{CaptureResponse, sha256_hex};

const FORMAT: DirectXPixelFormat = DirectXPixelFormat::B8G8R8A8UIntNormalized;
const FIRST_FRAME_WAIT: Duration = Duration::from_millis(1500);
const MAX_EDGE: u32 = 1440;
const QUALITY: f32 = 0.78;

fn err(what: &'static str) -> impl Fn(windows::core::Error) -> String {
    move |e| format!("capture: {what}: {e}")
}

#[derive(Clone)]
struct Bgra {
    width: u32,
    height: u32,
    data: Vec<u8>,
}

impl Bgra {
    fn from_rows(width: u32, height: u32, pitch: usize, src: &[u8]) -> Result<Self, String> {
        let row = width as usize * 4;
        if pitch < row || src.len() < pitch * (height as usize).saturating_sub(1) + row {
            return Err("capture: short texture readback".into());
        }
        let mut data = Vec::with_capacity(row * height as usize);
        for y in 0..height as usize {
            data.extend_from_slice(&src[y * pitch..y * pitch + row]);
        }
        Ok(Self {
            width,
            height,
            data,
        })
    }

    fn px(&self, x: u32, y: u32) -> &[u8] {
        let i = (y as usize * self.width as usize + x as usize) * 4;
        &self.data[i..i + 4]
    }
}

fn fit_edge(src: &Bgra, max_edge: u32) -> Bgra {
    if src.width <= max_edge && src.height <= max_edge {
        return src.clone();
    }
    let (w, h) = if src.width >= src.height {
        (
            max_edge,
            ((src.height as u64 * max_edge as u64) / src.width.max(1) as u64).max(1) as u32,
        )
    } else {
        (
            ((src.width as u64 * max_edge as u64) / src.height.max(1) as u64).max(1) as u32,
            max_edge,
        )
    };
    let mut data = vec![0u8; w as usize * h as usize * 4];
    for y in 0..h {
        let y0 = y as u64 * src.height as u64 / h as u64;
        let y1 = ((y as u64 + 1) * src.height as u64 / h as u64).max(y0 + 1);
        for x in 0..w {
            let x0 = x as u64 * src.width as u64 / w as u64;
            let x1 = ((x as u64 + 1) * src.width as u64 / w as u64).max(x0 + 1);
            let mut acc = [0u64; 4];
            for sy in y0..y1 {
                for sx in x0..x1 {
                    let p = src.px(sx as u32, sy as u32);
                    for c in 0..4 {
                        acc[c] += p[c] as u64;
                    }
                }
            }
            let n = (y1 - y0) * (x1 - x0);
            let dst = (y as usize * w as usize + x as usize) * 4;
            for c in 0..4 {
                data[dst + c] = (acc[c] / n) as u8;
            }
        }
    }
    Bgra {
        width: w,
        height: h,
        data,
    }
}

fn to_bgr24(src: &Bgra) -> (u32, Vec<u8>) {
    let stride = (src.width as usize * 3).div_ceil(4) * 4;
    let mut out = vec![0u8; stride * src.height as usize];
    for y in 0..src.height as usize {
        for x in 0..src.width as usize {
            let s = (y * src.width as usize + x) * 4;
            let d = y * stride + x * 3;
            out[d..d + 3].copy_from_slice(&src.data[s..s + 3]);
        }
    }
    (stride as u32, out)
}

unsafe extern "system" fn collect_monitor(
    m: HMONITOR,
    _: HDC,
    _: *mut RECT,
    lparam: LPARAM,
) -> BOOL {
    let out = unsafe { &mut *(lparam.0 as *mut Vec<(HMONITOR, bool, RECT)>) };
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetMonitorInfoW(m, &mut info) }.as_bool() {
        out.push((m, info.dwFlags & MONITORINFOF_PRIMARY != 0, info.rcMonitor));
    }
    BOOL(1)
}

fn enumerate_monitors() -> Vec<(HMONITOR, bool, RECT)> {
    let mut found: Vec<(HMONITOR, bool, RECT)> = Vec::new();
    // SAFETY: callback writes only to `found` during synchronous enumeration.
    let _ = unsafe {
        EnumDisplayMonitors(
            None,
            None,
            Some(collect_monitor),
            LPARAM(&mut found as *mut _ as isize),
        )
    };
    found.sort_by_key(|(_, primary, r)| (!primary, r.left, r.top));
    found
}

struct Stream {
    pool: Direct3D11CaptureFramePool,
    session: GraphicsCaptureSession,
    size: SizeInt32,
    rect: Option<RECT>,
    last: Option<(Bgra, String)>,
}

impl Stream {
    fn open(winrt: &IDirect3DDevice, item: GraphicsCaptureItem, rect: Option<RECT>) -> Result<Self, String> {
        let size = item.Size().map_err(err("item size"))?;
        if size.Width <= 0 || size.Height <= 0 {
            return Err("capture: empty item size".into());
        }
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(winrt, FORMAT, 2, size)
            .map_err(err("pool"))?;
        let session = pool.CreateCaptureSession(&item).map_err(err("session"))?;
        session.StartCapture().map_err(err("start"))?;
        Ok(Self {
            pool,
            session,
            size,
            rect,
            last: None,
        })
    }

    fn read_texture(
        device: &ID3D11Device,
        context: &ID3D11DeviceContext,
        texture: &ID3D11Texture2D,
        content: SizeInt32,
    ) -> Result<Bgra, String> {
        let mut desc = D3D11_TEXTURE2D_DESC::default();
        unsafe {
            texture.GetDesc(&mut desc);
            desc.Usage = D3D11_USAGE_STAGING;
            desc.BindFlags = 0;
            desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ.0 as u32;
            desc.MiscFlags = 0;
            let mut staging: Option<ID3D11Texture2D> = None;
            device
                .CreateTexture2D(&desc, None, Some(&mut staging))
                .map_err(err("staging"))?;
            let staging = staging.ok_or("capture: no staging")?;
            context.CopyResource(&staging, texture);
            let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
            context
                .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
                .map_err(err("map"))?;
            let w = (content.Width.max(1) as u32).min(desc.Width);
            let h = (content.Height.max(1) as u32).min(desc.Height);
            let res = if mapped.pData.is_null() {
                Err("capture: null data".into())
            } else {
                let len = mapped.RowPitch as usize * (h as usize).saturating_sub(1) + w as usize * 4;
                let slice = std::slice::from_raw_parts(mapped.pData as *const u8, len);
                Bgra::from_rows(w, h, mapped.RowPitch as usize, slice)
            };
            context.Unmap(&staging, 0);
            res
        }
    }

    /// Grab latest queued frame; if Windows queued no frame and we already captured before, reuse last frame cleanly.
    fn latest(
        &mut self,
        device: &ID3D11Device,
        context: &ID3D11DeviceContext,
        winrt: &IDirect3DDevice,
    ) -> Result<(&Bgra, &str, bool), String> {
        let wait = if self.last.is_none() {
            FIRST_FRAME_WAIT
        } else {
            Duration::ZERO
        };
        let deadline = Instant::now() + wait;
        let mut updated = false;
        loop {
            let mut newest = None;
            while let Ok(f) = self.pool.TryGetNextFrame() {
                if let Some(old) = newest.replace(f) {
                    let _ = old.Close();
                }
            }
            if let Some(frame) = newest {
                let content = frame.ContentSize().unwrap_or(SizeInt32::default());
                if content.Width > 0 && content.Height > 0 {
                    let surface = frame.Surface().map_err(err("surface"))?;
                    let access: IDirect3DDxgiInterfaceAccess =
                        surface.cast().map_err(err("access"))?;
                    let texture: ID3D11Texture2D =
                        unsafe { access.GetInterface() }.map_err(err("texture"))?;
                    let img = Self::read_texture(device, context, &texture, content);
                    let _ = frame.Close();
                    if content.Width != self.size.Width || content.Height != self.size.Height {
                        self.pool
                            .Recreate(winrt, FORMAT, 2, content)
                            .map_err(err("recreate"))?;
                        self.size = content;
                    }
                    let bgra = img?;
                    let hash = sha256_hex(&bgra.data);
                    updated = self.last.as_ref().map(|(_, h)| h != &hash).unwrap_or(true);
                    self.last = Some((bgra, hash));
                } else {
                    let _ = frame.Close();
                }
            }
            if self.last.is_some() || Instant::now() >= deadline {
                break;
            }
            std::thread::sleep(Duration::from_millis(8));
        }
        let (img, hash) = self
            .last
            .as_ref()
            .ok_or("capture: timed out waiting for frame")?;
        Ok((img, hash.as_str(), updated))
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        let _ = self.session.Close();
        let _ = self.pool.Close();
    }
}

/// Persistent hardware D3D11 + WIC capture engine keeping GraphicsCaptureSession open between frames.
pub struct CaptureEngine {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    winrt: IDirect3DDevice,
    wic: IWICImagingFactory,
    streams: HashMap<isize, Stream>,
    last_hash: Option<String>,
}

impl CaptureEngine {
    pub fn new() -> Result<Self, String> {
        let mut session = 0u32;
        if unsafe { ProcessIdToSessionId(GetCurrentProcessId(), &mut session) }.is_ok()
            && session == 0
        {
            return Err("capture: session 0".into());
        }
        if !GraphicsCaptureSession::IsSupported().unwrap_or(false) {
            return Err("capture: Windows.Graphics.Capture unsupported".into());
        }

        let mut device: Option<ID3D11Device> = None;
        let mut context: Option<ID3D11DeviceContext> = None;
        // SAFETY: creating hardware D3D11 device for WGC texture readback.
        unsafe {
            D3D11CreateDevice(
                None,
                D3D_DRIVER_TYPE_HARDWARE,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut context),
            )
        }
        .map_err(err("D3D11 device"))?;
        let device = device.ok_or("capture: no D3D11 device")?;
        let context = context.ok_or("capture: no D3D11 context")?;
        if let Ok(guard) = context.cast::<ID3D11Multithread>() {
            unsafe {
                let _ = guard.SetMultithreadProtected(true);
            }
        }
        let dxgi: IDXGIDevice = device.cast().map_err(err("DXGI"))?;
        let winrt: IDirect3DDevice = unsafe { CreateDirect3D11DeviceFromDXGIDevice(&dxgi) }
            .and_then(|i| i.cast())
            .map_err(err("WinRT device"))?;
        let wic: IWICImagingFactory =
            unsafe { CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER) }
                .map_err(err("wic factory"))?;

        Ok(Self {
            device,
            context,
            winrt,
            wic,
            streams: HashMap::new(),
            last_hash: None,
        })
    }

    pub fn stop_streams(&mut self) {
        self.streams.clear();
        self.last_hash = None;
    }

    fn encode_jpeg(&self, img: &Bgra) -> Result<Vec<u8>, String> {
        let (stride, rows) = to_bgr24(img);
        // SAFETY: COM is initialized on MTA; WIC objects are released on drop.
        unsafe {
            let stream = CreateStreamOnHGlobal(HGLOBAL::default(), true).map_err(err("stream"))?;
            let encoder = self
                .wic
                .CreateEncoder(&GUID_ContainerFormatJpeg, std::ptr::null())
                .map_err(err("encoder"))?;
            encoder
                .Initialize(&stream, WICBitmapEncoderNoCache)
                .map_err(err("encoder init"))?;
            let mut frame: Option<IWICBitmapFrameEncode> = None;
            let mut props: Option<IPropertyBag2> = None;
            encoder
                .CreateNewFrame(&mut frame, &mut props)
                .map_err(err("new frame"))?;
            let frame = frame.ok_or("capture: no wic frame")?;
            if let Some(props) = &props {
                let name = w!("ImageQuality");
                let bag = PROPBAG2 {
                    pstrName: PWSTR(name.as_ptr() as *mut u16),
                    ..Default::default()
                };
                let value = VARIANT {
                    Anonymous: VARIANT_0 {
                        Anonymous: ManuallyDrop::new(VARIANT_0_0 {
                            vt: VT_R4,
                            Anonymous: VARIANT_0_0_0 { fltVal: QUALITY },
                            ..Default::default()
                        }),
                    },
                };
                props.Write(1, &bag, &value).map_err(err("quality"))?;
            }
            frame.Initialize(props.as_ref()).map_err(err("frame init"))?;
            frame.SetSize(img.width, img.height).map_err(err("size"))?;
            let mut format: GUID = GUID_WICPixelFormat24bppBGR;
            frame.SetPixelFormat(&mut format).map_err(err("format"))?;
            if format != GUID_WICPixelFormat24bppBGR {
                return Err("capture: WIC refused 24-bit BGR".into());
            }
            frame
                .WritePixels(img.height, stride, &rows)
                .map_err(err("pixels"))?;
            frame.Commit().map_err(err("frame commit"))?;
            encoder.Commit().map_err(err("encoder commit"))?;

            let mut stat = STATSTG::default();
            stream.Stat(&mut stat, STATFLAG_NONAME).map_err(err("stat"))?;
            let len = usize::try_from(stat.cbSize).map_err(|_| "capture: too large")?;
            stream.Seek(0, STREAM_SEEK_SET, None).map_err(err("seek"))?;
            let mut out = vec![0u8; len];
            let mut read = 0u32;
            stream
                .Read(out.as_mut_ptr().cast(), len as u32, Some(&mut read))
                .ok()
                .map_err(err("read"))?;
            out.truncate(read as usize);
            if out.len() < 4 || out[..2] != [0xFF, 0xD8] {
                return Err("capture: invalid JPEG".into());
            }
            Ok(out)
        }
    }

    pub fn capture_frame(
        &mut self,
        window_only: Option<HWND>,
        display: Option<u32>,
        display_rect: Option<[i32; 4]>,
        client_last_hash: Option<&str>,
    ) -> Result<CaptureResponse, String> {
        use base64::Engine;

        let monitors = enumerate_monitors();
        let displays = monitors.len();
        let resolved_display = if window_only.is_none() {
            if let Some([dx, dy, dw, dh]) = display_rect {
                let idx = monitors
                    .iter()
                    .position(|(_, _, r)| {
                        r.left == dx
                            && r.top == dy
                            && (r.right - r.left) == dw
                            && (r.bottom - r.top) == dh
                    })
                    .ok_or_else(|| "capture: selected display not found".to_string())?;
                Some((idx + 1) as u32)
            } else {
                display
            }
        } else {
            display
        };
        let interop: IGraphicsCaptureItemInterop =
            windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()
                .map_err(err("interop"))?;

        let key = match window_only {
            Some(hwnd) => hwnd.0 as isize,
            None => -(resolved_display.unwrap_or(1).max(1) as isize),
        };

        // Close old streams from other targets/modes so Windows keeps only the active border.
        self.streams.retain(|&k, s| {
            if k != key {
                return false;
            }
            if key < 0 {
                let idx = (-key - 1) as usize;
                if let Some((_, _, rect)) = monitors.get(idx) {
                    return s.rect.map(|r| {
                        r.left == rect.left
                            && r.top == rect.top
                            && r.right == rect.right
                            && r.bottom == rect.bottom
                    }).unwrap_or(false);
                }
                return false;
            }
            true
        });

        if !self.streams.contains_key(&key) {
            let (item, rect): (GraphicsCaptureItem, Option<RECT>) = match window_only {
                Some(hwnd) => (
                    unsafe { interop.CreateForWindow(hwnd) }.map_err(err("window item"))?,
                    None,
                ),
                None => {
                    let idx = resolved_display.unwrap_or(1).saturating_sub(1) as usize;
                    let &(mon, _, rect) = monitors
                        .get(idx)
                        .or_else(|| monitors.first())
                        .ok_or_else(|| "capture: no monitor".to_string())?;
                    (
                        unsafe { interop.CreateForMonitor(mon) }.map_err(err("monitor item"))?,
                        Some(rect),
                    )
                }
            };
            let stream = Stream::open(&self.winrt, item, rect)?;
            self.streams.insert(key, stream);
        }

        let stream = self.streams.get_mut(&key).unwrap();
        let latest = stream.latest(&self.device, &self.context, &self.winrt);
        let (raw, hash, updated) = match latest {
            Ok((bgra, h, upd)) => (bgra.clone(), h.to_string(), upd),
            Err(e) => {
                self.streams.remove(&key);
                return Err(e);
            }
        };

        if let Some(prev) = client_last_hash {
            if prev == hash
                || (!updated && self.last_hash.as_deref() == Some(hash.as_str()))
            {
                self.last_hash = Some(hash.clone());
                return Ok(CaptureResponse {
                    image: None,
                    hash,
                    unchanged: true,
                    displays: Some(displays),
                });
            }
        }

        self.last_hash = Some(hash.clone());
        let fitted = fit_edge(&raw, MAX_EDGE);
        let jpeg = self.encode_jpeg(&fitted)?;
        let data_url = format!(
            "data:image/jpeg;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(jpeg)
        );
        Ok(CaptureResponse {
            image: Some(data_url),
            hash,
            unchanged: false,
            displays: Some(displays),
        })
    }
}
