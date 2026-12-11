import AppKit
import Foundation
import PDFKit
import Vision

func recognizeText(from cgImage: CGImage) -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    do {
        try handler.perform([request])
        let observations = request.results ?? []
        if observations.isEmpty {
            return ""
        }

        // Vision boundingBox uses bottom-left origin (y=1 at top, y=0 at bottom).
        // Sort top-to-bottom first, then group observations sharing the same visual row.
        let sortedTopDown = observations.sorted { a, b in
            if abs(a.boundingBox.midY - b.boundingBox.midY) > 0.008 {
                return a.boundingBox.midY > b.boundingBox.midY
            }
            return a.boundingBox.minX < b.boundingBox.minX
        }

        struct Row {
            var midY: CGFloat
            var height: CGFloat
            var items: [(x: CGFloat, text: String)]
        }

        var rows: [Row] = []
        for obs in sortedTopDown {
            guard let candidate = obs.topCandidates(1).first?.string else { continue }
            let box = obs.boundingBox
            var placed = false
            for idx in rows.indices {
                let tol = max(rows[idx].height, box.height) * 0.55
                if abs(box.midY - rows[idx].midY) <= max(tol, 0.012) {
                    rows[idx].items.append((x: box.minX, text: candidate))
                    placed = true
                    break
                }
            }
            if !placed {
                rows.append(Row(midY: box.midY, height: box.height, items: [(x: box.minX, text: candidate)]))
            }
        }

        let lines = rows.map { row in
            row.items.sorted { $0.x < $1.x }.map { $0.text }.joined(separator: "   ")
        }
        return lines.joined(separator: "\n")
    } catch {
        fputs("Vision OCR error: \(error.localizedDescription)\n", stderr)
        return ""
    }
}

guard CommandLine.arguments.count >= 2 else {
    fputs("Usage: paystub_ocr <file_path>\n", stderr)
    exit(1)
}

let path = CommandLine.arguments[1]
let url = URL(fileURLWithPath: path)
let ext = url.pathExtension.lowercased()

if ext == "pdf" {
    guard let doc = PDFDocument(url: url) else {
        fputs("Failed to open PDF\n", stderr)
        exit(2)
    }
    var collected: [String] = []
    let pageLimit = min(doc.pageCount, 4)
    for idx in 0..<pageLimit {
        guard let page = doc.page(at: idx) else { continue }
        let directText = (page.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if directText.count >= 40 {
            collected.append(directText)
        } else {
            let bounds = page.bounds(for: .mediaBox)
            let scale: CGFloat = 2.0
            let size = NSSize(width: max(600, bounds.width * scale), height: max(800, bounds.height * scale))
            let img = page.thumbnail(of: size, for: .mediaBox)
            var rect = NSRect(origin: .zero, size: img.size)
            if let cgImg = img.cgImage(forProposedRect: &rect, context: nil, hints: nil) {
                let ocr = recognizeText(from: cgImg)
                if !ocr.isEmpty {
                    collected.append(ocr)
                }
            }
        }
    }
    print(collected.joined(separator: "\n"))
} else {
    guard let img = NSImage(contentsOf: url) else {
        fputs("Failed to open image\n", stderr)
        exit(2)
    }
    var rect = NSRect(origin: .zero, size: img.size)
    guard let cgImg = img.cgImage(forProposedRect: &rect, context: nil, hints: nil) else {
        fputs("Failed to decode image\n", stderr)
        exit(2)
    }
    print(recognizeText(from: cgImg))
}
