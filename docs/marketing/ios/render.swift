// swift render.swift <xcresulttool exported attachments folder> <output directory> phone|pad
import AppKit

let args = CommandLine.arguments
guard args.count == 4, ["phone", "pad"].contains(args[3]) else { fatalError("Expected input folder, output folder and phone|pad") }
let pad = args[3] == "pad"
let source = URL(fileURLWithPath: args[1])
let destination = URL(fileURLWithPath: args[2])
let width = pad ? 2048 : 1320
let height = pad ? 2732 : 2868
let w = CGFloat(width), h = CGFloat(height)
let manifest = try JSONSerialization.jsonObject(with: Data(contentsOf: source.appendingPathComponent("manifest.json"))) as! [[String:Any]]
let files = manifest.flatMap { $0["attachments"] as! [[String:Any]] }
let pages = [
    ("01-Life", "いつか叶えたいことを、", "ひとつのリストに。", "人生リストはログインなしで使えます"),
    ("02-Steps", "大きな夢を、", "小さな一歩に。", "目標ごとにメモとアクションを記録"),
    ("03-Year", "今年の目標を、", "月ごとに振り返る。", "年間ボードの利用にはログインが必要です"),
    ("04-Share", "叶えた喜びを、", "一枚の画像に。", "達成した目標を選んでシェア")
]
func rgb(_ value: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(value >> 16)/255, green: CGFloat((value >> 8) & 255)/255,
            blue: CGFloat(value & 255)/255, alpha: 1)
}
for (index,page) in pages.enumerated() {
    let matches = files.filter { ($0["suggestedHumanReadableName"] as? String)?.hasPrefix(page.0 + "_") == true }
    guard matches.count == 1, let file = matches[0]["exportedFileName"] as? String,
          let shot = NSImage(contentsOf: source.appendingPathComponent(file)) else { fatalError(page.0) }
    let canvas = CGContext(data:nil, width:width, height:height, bitsPerComponent:8, bytesPerRow:0,
                           space:CGColorSpace(name:CGColorSpace.sRGB)!, bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext:canvas, flipped:false)
    let dark = index == 1
    let ink = rgb(dark ? 0xFFFFFF : 0x123D36)
    let accent = rgb(dark ? 0xB1E8CF : 0x076656)
    let bg = rgb([0xE4F4EC,0x104F45,0xFDF2D5,0xECF5E7][index])
    bg.setFill()
    NSRect(x:0,y:0,width:w,height:h).fill()
    let scale: CGFloat = pad ? 1.12 : 1
    func line(_ text: String, top: CGFloat, size: CGFloat, color: NSColor, bold: Bool) {
        let font = NSFont(name: bold ? "HiraginoSans-W7" : "HiraginoSans-W5", size:size*scale)!
        let attributes: [NSAttributedString.Key:Any] = [.font:font,.foregroundColor:color]
        let bounds = text.size(withAttributes: attributes)
        precondition(bounds.width < w*0.95)
        text.draw(at:NSPoint(x:(w-bounds.width)/2,y:h-top*scale-bounds.height),withAttributes:attributes)
    }
    line(page.1,top:110,size:94,color:ink,bold:true)
    line(page.2,top:242,size:104,color:accent,bold:true)
    line(page.3,top:420,size:44,color:ink,bold:false)
    let sw = w * (pad ? 0.83 : 0.86)
    let sh = sw * shot.size.height / shot.size.width
    let box = NSRect(x:(w-sw)/2,y:h-585*scale-sh,width:sw,height:sh)
    let shape = NSBezierPath(roundedRect:box,xRadius:pad ? 52 : 85,yRadius:pad ? 52 : 85)
    NSGraphicsContext.saveGraphicsState()
    let shadow = NSShadow()
    shadow.shadowBlurRadius = 50
    shadow.shadowOffset = NSSize(width:0,height:-20)
    shadow.shadowColor = rgb(0x052E2A).withAlphaComponent(0.24)
    shadow.set()
    NSColor.white.setFill()
    shape.fill()
    NSGraphicsContext.restoreGraphicsState()
    shape.addClip()
    NSGraphicsContext.current?.imageInterpolation = .high
    shot.draw(in:box)
    NSGraphicsContext.restoreGraphicsState()
    let folder = destination.appendingPathComponent(index == 2 ? "preview-only" : "candidates")
    try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
    let bitmap = NSBitmapImageRep(cgImage: canvas.makeImage()!)
    try bitmap.representation(using:.png,properties:[:])!.write(to:folder.appendingPathComponent(args[3]+"-"+page.0+".png"))
}
