// Only the foreground app's main chat is eligible. Never enter another
// embedded panel, a composer, tool button or a secondary window.
import AppKit
import ApplicationServices
import CryptoKit

typealias AX = AXUIElement
func attr(_ node: AX, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(node, key as CFString, &value) == .success else { return nil }
    return value
}
func element(_ node: AX, _ key: String) -> AX? {
    guard let v = attr(node, key), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
    return (v as! AX)
}
func children(_ node: AX) -> [AX] { attr(node, "AXChildren") as? [AX] ?? [] }
func role(_ node: AX) -> String { attr(node, "AXRole") as? String ?? "" }
func classes(_ node: AX) -> [String] { attr(node, "AXDOMClassList") as? [String] ?? [] }
func label(_ node: AX) -> String {
    let title = attr(node, "AXTitle") as? String ?? ""
    return title.isEmpty ? (attr(node, "AXDescription") as? String ?? "") : title
}
func frame(_ node: AX) -> CGRect? {
    var values: CFArray?
    guard
        AXUIElementCopyMultipleAttributeValues(node, ["AXPosition", "AXSize"] as CFArray, [], &values)
            == .success,
        let pair = values as? [AXValue], pair.count == 2,
        CFGetTypeID(pair[0]) == AXValueGetTypeID(), CFGetTypeID(pair[1]) == AXValueGetTypeID()
    else { return nil }
    var p = CGPoint.zero
    var s = CGSize.zero
    guard AXValueGetValue(pair[0], .cgPoint, &p), AXValueGetValue(pair[1], .cgSize, &s),
        p.y.isFinite, abs(p.y) < 10_000_000
    else { return nil }
    return CGRect(origin: p, size: s)
}
let skip: Set<String> = [
    "AXTextField", "AXSecureTextField", "AXTextArea", "AXButton", "AXToolbar", "AXMenu", "AXOutline",
    "AXWebArea", "AXPopUpButton",
]
func chat(_ win: AX) -> (AX, AX)? {
    var stack = [(win, false)]
    var main: AX?
    var count = 0
    while let (node, inside) = stack.popLast() {
        count += 1
        if count > 3000 { return nil }
        let r = role(node)
        if r == "AXStaticText" || (skip.contains(r) && (inside || r != "AXWebArea")) { continue }
        if inside && attr(node, "AXSubrole") as? String == "AXLandmarkMain" {
            if main != nil { return nil }
            main = node
            continue
        }
        stack += children(node).map { ($0, inside || r == "AXWebArea") }
    }
    guard let main else { return nil }
    var queue = [main]
    for i in 0..<350 {
        if i >= queue.count { break }
        let node = queue[i]
        let r = role(node)
        if skip.contains(r) || r == "AXStaticText" { continue }
        if classes(node).contains("thread-scroll-container") { return (main, node) }
        queue += children(node).prefix(350 - queue.count)
    }
    return nil
}

// Recheck the original scroll container without walking every sidebar on
// every animation frame. A detached element or a nested web view fails closed.
func sameChat(_ region: AX, _ main: AX, _ win: AX) -> Bool {
    guard classes(region).contains("thread-scroll-container"),
        attr(main, "AXSubrole") as? String == "AXLandmarkMain"
    else { return false }
    var current = region
    var found = false
    var web = 0
    for _ in 0..<64 {
        guard let parent = element(current, "AXParent") else { break }
        if CFEqual(parent, win) { return found && web == 1 }
        if CFEqual(parent, main) { found = true }
        if role(parent) == "AXWebArea" {
            guard found else { return false }
            web += 1
        }
        current = parent
    }
    return false
}

func nestedPanel(_ control: AX, _ win: AX) -> Bool {
    var n = control
    var web = 0
    for _ in 0..<64 {
        guard let parent = element(n, "AXParent") else { return false }
        if CFEqual(parent, win) { return web >= 2 }
        n = parent
        if role(n) == "AXWebArea" { web += 1 }
    }
    return false
}

private let numberPattern = try! NSRegularExpression(
    pattern:
        #"^(?:跳转到用户消息\s*|跳至使用者訊息\s*|Jump to user message )([1-9]\d{0,6})(?:, bookmarked turn|，已添加书签)?$"#,
    options: .caseInsensitive)
func railNumber(_ button: AX) -> Int? {
    guard role(button) == "AXButton" else { return nil }
    let name = label(button)
    guard let m = numberPattern.firstMatch(in: name, range: NSRange(name.startIndex..., in: name)),
        let range = Range(m.range(at: 1), in: name)
    else { return nil }
    return Int(name[range])
}
func navigation(_ main: AX, _ region: AX) -> [AX] {
    var stack = [main]
    var rail: AX?
    var budget = 180
    while let n = stack.popLast() {
        budget -= 1
        if budget < 0 { return [] }
        if CFEqual(n, region) || role(n) != "AXGroup" { continue }
        if attr(n, "AXSubrole") as? String == "AXLandmarkNavigation" {
            if ["用户消息", "使用者訊息", "user messages"].contains(label(n).lowercased()) {
                if rail != nil { return [] }
                rail = n
            }
        } else {
            stack += children(n)
        }
    }
    guard let rail else { return [] }
    stack = [rail]
    var result = [AX]()
    budget = 4096
    while let n = stack.popLast() {
        budget -= 1
        if budget < 0 { return [] }
        switch role(n) {
        case "AXGroup": stack += children(n).reversed()
        case "AXButton":
            guard railNumber(n) == result.count + 1 else { return [] }
            result.append(n)
        default: break
        }
    }
    return result
}
func clean(_ text: String) -> String {
    String(
        String.UnicodeScalarView(
            text.unicodeScalars.filter { !$0.properties.isWhitespace && $0.value != 0xfeff }))
}
func content(_ row: AX) -> (String, AX)? {
    var stack = [row]
    var target: AX?
    var text = ""
    var count = 0
    while let n = stack.popLast() {
        count += 1
        if count > 512 { return nil }
        let r = role(n)
        if r == "AXStaticText" {
            if let value = attr(n, "AXValue") as? String, !value.isEmpty {
                if target == nil { target = n }
                text += value
            }
        } else if !skip.contains(r) {
            let nodes = children(n)
            if nodes.isEmpty && r == "AXLink" {
                if target == nil { target = n }
                text += label(n)
            } else {
                stack += nodes.reversed()
            }
        }
        if text.utf16.count > 8192 { return nil }
    }
    guard let target else { return nil }
    return (clean(text), target)
}
func digest(_ nonce: String, _ text: String) -> String {
    SHA256.hash(data: Data((nonce + "|" + text).utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
}
struct Item {
    let node: AX
    let row: String
    let rect: CGRect
    let reply: Bool
    init?(_ node: AX, _ text: String, _ nonce: String, _ port: CGRect, _ reply: Bool = false) {
        guard let rect = frame(node) else { return nil }
        self.node = node
        self.rect = rect
        self.reply = reply
        let v = port.intersection(rect)
        let prefix =
            text.unicodeScalars.count > 28 && !reply
            ? digest(nonce, String(text.unicodeScalars.prefix(28))) : "-"
        let fields = [
            reply ? "a" : "q", digest(nonce, text), prefix, (v.height > 2 && v.width > 1) ? "1" : "0",
            String(Int(rect.minY)),
        ]
        self.row = fields.joined(separator: ",")
    }
}
struct Page {
    var items = [Item]()
    var edges = [AX]()
    init(_ region: AX, _ nonce: String, _ win: AX) {
        guard let box = frame(region), let bounds = frame(win) else { return }
        let port = box.intersection(bounds)
        var queue = [region]
        var users = [AX]()
        for i in 0..<32 {
            guard i < queue.count else { break }
            let nodes = children(queue[i])
            users = nodes.filter { classes($0).contains("bg-user-message") }
            if !users.isEmpty {
                edges = nodes.filter {
                    ["AXGroup", "AXHeading", "AXStaticText", "AXList"].contains(role($0))
                }
                break
            }
            for n in nodes where queue.count < 32 && ["AXGroup", "AXList", "AXListItem"].contains(role(n)) {
                queue.append(n)
            }
        }
        if users.count > 128 { return }
        for n in users {
            guard let (s, t) = content(n) else { continue }
            if s.utf16.count >= 5, let item = Item(t, s, nonce, port) { items.append(item) }
        }
        // A reply fingerprint only identifies a page. It cannot satisfy the destination.
        if items.isEmpty {
            var scan = [region]
            for i in 0..<128 {
                if i >= scan.count || items.count >= 32 { break }
                let n = scan[i]
                let r = role(n)
                if skip.contains(r) || classes(n).contains("bg-user-message") { continue }
                if r == "AXStaticText", let value = attr(n, "AXValue") as? String {
                    for line in value.prefix(960).split(separator: "\n").prefix(24) {
                        let s = clean(String(line))
                        if s.utf16.count >= 24,
                            let item = Item(n, String(s.unicodeScalars.prefix(40)), nonce, port, true)
                        {
                            items.append(item)
                            break
                        }
                    }
                } else {
                    scan += children(n).prefix(128 - scan.count)
                }
            }
        }
    }
    // Scan for loading indicators only if an edge stalls or a gap spans the target.
    var loader: AX? {
        edges.first { n in
            guard attr(n, "AXSubrole") as? String == "AXApplicationStatus" else { return false }
            return ([label(n)] + children(n).prefix(6).compactMap { attr($0, "AXValue") as? String }).contains
            {
                [
                    "正在加载更早的消息", "加载更早的消息中", "loading earlier messages", "loading previous messages",
                    "loading older messages",
                ].contains($0.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "… .\n")))
            }
        }
    }
    func edge(down: Bool, alternate: Bool) -> AX? {
        if !down, alternate, let loader { return loader }
        if !alternate,
            let item = down
                ? items.max(by: { $0.rect.minY < $1.rect.minY })
                : items.min(by: { $0.rect.minY < $1.rect.minY })
        {
            return item.node
        }
        return down ? edges.last : edges.first
    }
}
