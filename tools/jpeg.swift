// Đổi ảnh sang JPEG cho bản web tĩnh (tools/export_static.py gọi), sang AVIF cho ảnh thu nhỏ (tools/make_thumbs.py gọi):
// đuôi file đích quyết định định dạng. Thu nhỏ cạnh dài còn tối đa MAX
// (không phóng to ảnh nhỏ), lót nền trắng dưới phần trong suốt của PNG (khung ảnh trên web có nền --plate:#fff,
// nên ảnh trông y như cũ), nén với chất lượng QUALITY (0 đến 1). Chỉ dùng thư viện có sẵn của macOS.
// Bản AVIF luôn có cạnh chẵn (co lại nhiều nhất 1px, không cắt): macOS chia ảnh lớn thành nhiều ô, ảnh chia ô mà cạnh lẻ
// thì Chrome chỉ vẽ ra ô trắng.
//
// Chạy:  swift tools/jpeg.swift MAX QUALITY < danh_sách
// Mỗi dòng của danh sách: "đường dẫn nguồn<TAB>đường dẫn đích". In ra các ảnh không đổi được, mỗi dòng một ảnh.
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let maxSide = Int(CommandLine.arguments[1])!
let quality = Double(CommandLine.arguments[2])!
var jobs: [(String, String)] = []
while let line = readLine() {
    let parts = line.components(separatedBy: "\t")
    if parts.count == 2 { jobs.append((parts[0], parts[1])) }
}

func convert(_ src: String, _ dst: String) -> Bool {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: src) as CFURL, nil) else { return false }
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: maxSide,
    ]
    let avif = dst.hasSuffix(".avif")
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return false }
    let width = avif && image.width > 1 ? image.width & ~1 : image.width
    let height = avif && image.height > 1 ? image.height & ~1 : image.height
    guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!,
                              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
    let rect = CGRect(x: 0, y: 0, width: width, height: height)
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(rect)
    ctx.interpolationQuality = .high
    ctx.draw(image, in: rect)
    let url = URL(fileURLWithPath: dst)
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard let flat = ctx.makeImage(),
          let out = CGImageDestinationCreateWithURL(url as CFURL, (avif ? "public.avif" : UTType.jpeg.identifier) as CFString, 1, nil) else { return false }
    CGImageDestinationAddImage(out, flat, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    return CGImageDestinationFinalize(out)
}

let lock = NSLock()
var failed: [String] = []
DispatchQueue.concurrentPerform(iterations: jobs.count) { i in
    if !convert(jobs[i].0, jobs[i].1) {
        lock.lock(); failed.append(jobs[i].0); lock.unlock()
    }
}
for f in failed { print(f) }
