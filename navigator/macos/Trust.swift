import AppKit
import ApplicationServices
import CryptoKit
import Darwin

// Managed mode has no networking. Only the desktop can add a trusted key.
// Files live under the private working directory selected by the local plugin.
let managed = CommandLine.arguments.contains("--managed")
let helperProtocol = "atlas-nav-3"
var joining = false
var prompt: Process?
private var lastPrompt = UInt64(0)
private var lastJoin = ""
func validate(_ key: String, _ sig: String, _ wire: String) -> Bool {
    guard let raw = unhex(key), let value = unhex(sig, size: 64),
        let pub = try? Curve25519.Signing.PublicKey(rawRepresentation: raw)
    else { return false }
    return pub.isValidSignature(value, for: Data(wire.utf8))
}
enum Pin: Equatable { case fresh, known, changed, revoked, invalid }
struct Peer {
    let key: String
    let file: String
    init?(_ slot: String, _ key: String) {
        guard unhex(slot, size: 16) != nil, unhex(key) != nil else { return nil }
        self.key = key
        self.file = "peer-" + slot
    }
    func pin() -> Pin {
        let fd = open(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        guard fd >= 0 else { return errno == ENOENT ? .fresh : .invalid }
        defer { close(fd) }
        var s = stat()
        guard fstat(fd, &s) == 0, s.st_uid == getuid(), (s.st_mode & S_IFMT) == S_IFREG,
            (s.st_mode & 0o077) == 0, s.st_nlink == 1, s.st_size == 64 || s.st_size == 7
        else { return .invalid }
        var bytes = [UInt8](repeating: 0, count: Int(s.st_size))
        guard read(fd, &bytes, Int(s.st_size)) == s.st_size else { return .invalid }
        let saved = String(decoding: bytes, as: UTF8.self)
        if saved == "revoked" { return .revoked }
        guard unhex(saved) != nil else { return .invalid }
        return saved == key ? .known : .changed
    }
    // Only an explicit desktop confirmation may replace a previous binding.
    func remember(replacing: Bool) -> Bool {
        let current = pin()
        if current == .known { return true }
        guard current != .invalid && (replacing || current == .fresh) else { return false }
        let temp = ".pin-" + UUID().uuidString
        let fd = open(temp, O_CREAT | O_WRONLY | O_EXCL | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { return false }
        defer { unlink(temp) }
        let count = key.withCString { write(fd, $0, 64) }
        guard close(fd) == 0, count == 64 else { return false }
        if replacing { return rename(temp, file) == 0 }
        return renamex_np(temp, file, UInt32(RENAME_EXCL)) == 0
    }
}

// Check only elapsed time. No input monitoring, key capture or polling.
func recentInput() -> Bool {
    #if ATLAS_FIXTURE
        return true  // Playwright drives a separate synthetic Chrome window.
    #else
        return [CGEventType.leftMouseUp, .keyDown, .keyUp].contains {
            let seconds = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0)
            return seconds >= 0 && seconds <= 5
        }
    #endif
}
func approve(_ code: String) -> Bool {
    signal(SIGTERM, SIG_DFL)
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let alert = NSAlert()
    #if ATLAS_FIXTURE
        alert.messageText = "隔离测试 · 配对窗口将自动取消"
        alert.addButton(withTitle: "取消")
        let delay: Double = 0.35
    #else
        let delay: Double = 45
        alert.messageText = "信任这台服务器的对话时间线？"
        alert.informativeText =
            "请核对远程时间线中的识别码。\n\n" + code + "\n\n信任后，点轮次可在前台 Codex 主对话中定位。可在 Mac 本地时间线设置里撤销。仅在你刚刚发起连接时允许。"
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "识别码一致，信任")
    #endif
    app.activate(ignoringOtherApps: true)
    let timeout = Timer(timeInterval: delay, repeats: false) { _ in NSApp.abortModal() }
    RunLoop.main.add(timeout, forMode: .modalPanel)
    defer {
        timeout.invalidate()
        alert.window.orderOut(nil)
        app.hide(nil)
    }
    return alert.runModal() == .alertSecondButtonReturn
}

func enrollment(_ fields: [String], _ control: AX, _ win: AX) {
    guard managed, !joining, fields.count == 2, fields[0].utf8.count < 160, fields[1].hasPrefix("atsig-"),
        nestedPanel(control, win), focused(control, win)
    else { return }
    let h = fields[0].components(separatedBy: "-")
    guard h.count == 5, h[0] == "atjoin2", h[1].count == 32, h[1].allSatisfy({ $0.isHexDigit }),
        let at = Double(h[2]), abs(Date().timeIntervalSince1970 - at) < 60,
        let peer = Peer(h[4], h[3]),
        let bytes = unhex(h[3]), validate(h[3], String(fields[1].dropFirst(6)), fields[0]),
        lastJoin != fields[0]
    else { return }
    let id = SHA256.hash(data: bytes).prefix(8).map { String(format: "%02X", $0) }
    let code = stride(from: 0, to: 8, by: 2).map { id[$0] + id[$0 + 1] }.joined(separator: " ")
    guard label(control) == "确认连接 " + code, let parent = element(control, "AXParent"),
        classes(parent) == ["atlas-join-" + h[1]], role(parent) == "AXGroup",
        focused(control, win)
    else { return }
    let allowed = peer.pin() == .known
    if !allowed && milliseconds() - lastPrompt < 3000 { return }
    lastJoin = fields[0]
    lastPrompt = milliseconds()
    guard AXUIElementPerformAction(control, "AXPress" as CFString) == .success else { return }
    func finish(_ approved: Bool) {
        joining = false
        prompt = nil
        // Never redirect focus from another app or a different panel.
        func deliver(_ attempts: Int) {
            guard classes(control) == fields else { return }
            guard focused(control, win) else {
                if attempts > 0 {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { deliver(attempts - 1) }
                } else {
                    log("enrollment-inactive")
                }
                return
            }
            let confirmed = allowed ? peer.pin() == .known : (approved && peer.remember(replacing: true))
            let status = confirmed ? "connected" : "declined"
            let targets = children(parent).filter {
                role($0) == "AXButton" && classes($0) == ["atresult-" + h[1] + "-" + status]
                    && label($0) == "定位回执 " + status
            }
            if targets.count == 1 && AXUIElementPerformAction(targets[0], "AXPress" as CFString) == .success {
                log(status)
            } else {
                log("no-enrollment-receipt")
            }
        }
        deliver(50)
    }
    if allowed { return finish(true) }
    // AppKit's modal loop can stop the observer's outer CFRunLoop. Keep
    // native confirmation in a short-lived child with no access to the pipe.
    joining = true
    let dialog = Process()
    dialog.executableURL = Bundle.main.executableURL
    dialog.arguments = ["--confirm", code]
    dialog.standardInput = FileHandle.nullDevice
    dialog.standardOutput = FileHandle.nullDevice
    dialog.terminationHandler = { child in
        let accepted = child.terminationReason == .exit && child.terminationStatus == 0
        DispatchQueue.main.async { finish(accepted) }
    }
    prompt = dialog
    do { try dialog.run() } catch { finish(false) }
}
