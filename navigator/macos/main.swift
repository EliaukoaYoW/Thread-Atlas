// Thin macOS adapter. Install no launch agent, open no sockets, and handle
// only signed requests from the focused panel during a local MCP session.
import AppKit
import ApplicationServices
import CryptoKit
import Darwin

func log(_ s: String) {
    print(s)
    fflush(stdout)
}
func die(_ s: String) -> Never {
    log(s)
    exit(2)
}
func milliseconds() -> UInt64 { DispatchTime.now().uptimeNanoseconds / 1_000_000 }
struct Pair: Decodable {
    let secret: String
    let expires: Int64
}
func unhex(_ hex: String, size: Int = 32) -> Data? {
    guard hex.utf8.count == size * 2,
        hex.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
    else { return nil }
    var bytes = Data()
    for i in stride(from: 0, to: size * 2, by: 2) {
        guard let byte = UInt8(hex.dropFirst(i).prefix(2), radix: 16) else { return nil }
        bytes.append(byte)
    }
    return bytes
}
if CommandLine.arguments.contains("--protocol") {
    #if ATLAS_FIXTURE
        log("fixture-only")
    #else
        log(helperProtocol)
    #endif
    exit(0)
}
if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--confirm" {
    let code = CommandLine.arguments[2]
    guard code.range(of: "^[A-F0-9]{4}( [A-F0-9]{4}){3}$", options: .regularExpression) != nil else {
        exit(2)
    }
    exit(approve(code) ? 0 : 1)
}
if CommandLine.arguments.contains("--permission") {
    let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true]
    log(AXIsProcessTrustedWithOptions(options as CFDictionary) ? "allowed" : "permission")
    exit(0)
}
let remaining: Double
let deadline: UInt64
let sessionKey: SymmetricKey?
if managed {
    remaining = 0
    deadline = UInt64.max
    sessionKey = nil
} else {
    guard let line = readLine(), line.utf8.count <= 512,
        let pair = try? JSONDecoder().decode(Pair.self, from: Data(line.utf8)),
        let key = unhex(pair.secret)
    else { die("invalid-pair") }
    remaining = Double(pair.expires) / 1000 - Date().timeIntervalSince1970
    guard remaining > 0 && remaining <= 1800 else { die("expired") }
    deadline = milliseconds() + UInt64(remaining * 1000)
    sessionKey = SymmetricKey(data: key)
}
guard AXIsProcessTrusted() else { die("permission") }
#if ATLAS_FIXTURE
    guard let app = NSWorkspace.shared.frontmostApplication, app.bundleIdentifier == "com.google.Chrome"
    else { die("fixture-inactive") }
#else
    guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex").first
    else { die("codex-inactive") }
#endif
let pid = app.processIdentifier
if managed {
    let lock = open("assistant.lock", O_RDWR | O_CREAT | O_NOFOLLOW, 0o600)
    guard lock >= 0 else { die("lock-error") }
    if flock(lock, LOCK_EX | LOCK_NB) != 0 { die("shared") }
    // Keep this descriptor open until process exit. The kernel releases it even on a crash.
}
let root = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(root, 0.20)
func foreground() -> Bool {
    NSWorkspace.shared.frontmostApplication?.processIdentifier == pid && milliseconds() < deadline
}
func focused(_ n: AX, _ w: AX) -> Bool {
    guard foreground(), let win = element(root, "AXFocusedWindow"), CFEqual(win, w),
        let f = element(root, "AXFocusedUIElement")
    else { return false }
    return CFEqual(f, n)
}
func signature(_ fields: [String]) -> (String, String, Peer?)? {
    guard fields.count >= (managed ? 5 : 3), fields.count <= 516, fields[0].hasPrefix("atv1-"),
        let tag = fields.last, tag.hasPrefix("atsig-")
    else { return nil }
    let wire = fields.dropLast(managed ? 3 : 1).joined(separator: " ")
    guard wire.utf8.count <= 24576 else { return nil }
    let sig = String(tag.dropFirst(6))
    var peer: Peer?
    if managed {
        let field = fields[fields.count - 2]
        let key = String(field.dropFirst(5))
        let tag = fields[fields.count - 3]
        guard field.hasPrefix("atpk-"), tag.hasPrefix("atpeer-"),
            let source = Peer(String(tag.dropFirst(7)), key),
            validate(key, sig, wire + " " + tag)
        else { return nil }
        peer = source
    } else {
        guard let bytes = unhex(sig), let sessionKey,
            HMAC<SHA256>.isValidAuthenticationCode(bytes, authenticating: Data(wire.utf8), using: sessionKey)
        else { return nil }
    }
    return (wire, String(fields[0].dropFirst(5).prefix(32)), peer)
}
final class Request {
    let epoch: UInt64, nonce: String, control: AX, win: AX, main: AX, region: AX
    let start = milliseconds()
    var timer: Timer?
    var rail: [AX]?
    var lastEdge: AX?
    var railFocus: (AX, UInt64)?
    var actionCount = 0
    var heartbeat = milliseconds()
    func settling() -> Bool {
        guard let (button, until) = railFocus, milliseconds() < until, foreground(),
            peer?.pin() == originalPin,
            let current = element(root, "AXFocusedWindow"), CFEqual(current, win),
            classes(control).first?.hasPrefix("atv1-" + nonce + "-") == true
        else { return false }
        guard let focus = element(root, "AXFocusedUIElement") else { return true }
        return role(focus) == "AXWebArea" || CFEqual(focus, control) || CFEqual(focus, button)
    }
    var idleTicks = 0
    let exact: Set<String>
    let peer: Peer?
    var originalPin: Pin?
    init?(_ control: AX, _ win: AX, _ wire: String, _ nonce: String, _ peer: Peer?) {
        guard let (main, region) = chat(win), focused(control, win) else {
            log("no-chat")
            return nil
        }
        self.epoch = wire.withCString {
            atlas_start($0, UInt64(Date().timeIntervalSince1970), milliseconds())
        }
        guard self.epoch != 0 else {
            log("rejected")
            return nil
        }
        self.control = control
        self.win = win
        self.main = main
        self.region = region
        self.nonce = nonce
        let tokens = wire.split(separator: " ")
        let target = tokens[0].split(separator: "-")[4]
        let prefix = "atq-" + target + "-"
        exact = Set(tokens.filter { $0.hasPrefix(prefix) }.map { String($0.suffix(32)) })
        self.peer = peer
        originalPin = peer?.pin()
    }
    func valid() -> Bool {
        guard peer?.pin() == originalPin else { return false }
        // Take one focus snapshot. Two successive reads can straddle the
        // transfer from the exact rail button back to the panel.
        guard foreground(), classes(control).first?.hasPrefix("atv1-" + nonce + "-") == true,
            let current = element(root, "AXFocusedWindow"), CFEqual(current, win),
            let focus = element(root, "AXFocusedUIElement")
        else {
            return false
        }
        if CFEqual(focus, control) { return true }
        // AXPress can transfer focus to the precise native button we just
        // pressed. Never override the composer or a different user click.
        guard let (button, until) = railFocus else { return false }
        return milliseconds() < until && CFEqual(focus, button)
    }
    func receipt(_ code: String) -> Bool {
        guard valid(), let parent = element(control, "AXParent"),
            classes(parent) == ["atlas-receipts-" + nonce], role(parent) == "AXGroup"
        else { return false }
        if code == "accepted" { return AXUIElementPerformAction(control, "AXPress" as CFString) == .success }
        let candidates = children(parent).filter {
            role($0) == "AXButton" && classes($0) == ["atresult-" + nonce + "-" + code]
        }
        guard candidates.count == 1, label(candidates[0]) == "定位回执 " + code, valid() else { return false }
        return AXUIElementPerformAction(candidates[0], "AXPress" as CFString) == .success
    }
    func finish(_ code: String) {
        timer?.invalidate()
        timer = nil
        atlas_cancel(epoch)
        if active === self {
            if code != "cancelled" && !receipt(code) { log("receipt-missed") }
            active = nil
            if code == "cancelled" && foreground() { recheckAfterCancel(win) }
        }
        log("\(code) ms=\(milliseconds()-start) actions=\(actionCount) rail=\(railFocus != nil)")
    }
    func schedule(_ seconds: Double) {
        timer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
            autoreleasepool { self?.step() }
        }
    }
    func step() {
        guard active === self else { return }
        guard valid() else {
            if settling() { return schedule(0.025) }
            return finish("cancelled")
        }
        if milliseconds() - heartbeat >= 1500 && focused(control, win) {
            guard receipt("accepted") else { return finish("cancelled") }
            heartbeat = milliseconds()
        }
        if !sameChat(region, main, win) {
            guard let (m, r) = chat(win), CFEqual(m, main), CFEqual(r, region) else {
                return finish("no-anchor")
            }
        }
        let page = Page(region, nonce, win)
        // A local match takes precedence. Avoid enumerating hundreds of
        // native rail buttons when the destination is already mounted.
        if rail == nil
            && !page.items.contains(where: {
                !$0.reply && exact.contains(String($0.row.dropFirst(2).prefix(32)))
            })
        {
            rail = navigation(main, region)
        }
        let snapshot = page.items.map { $0.row }.joined(separator: "\n")
        // The scan can span an AX focus transition. Avoid consuming a
        // terminal decision while the panel cannot receive its receipt.
        guard valid() else {
            if settling() { return schedule(0.025) }
            return finish("cancelled")
        }
        let decision = snapshot.withCString {
            atlas_step(epoch, milliseconds(), $0, UInt32(rail?.count ?? 0))
        }
        let i = Int(decision.index)
        var target: AX?
        switch Int(decision.kind) {
        case AT_WAIT:
            idleTicks += 1
            return schedule(idleTicks < 4 ? 0.044 : 0.12)
        case AT_RAIL:
            guard let buttons = rail, i > 0, i <= buttons.count, railNumber(buttons[i - 1]) == i,
                attr(buttons[i - 1], "AXEnabled") as? Bool == true, valid()
            else {
                rail = []
                return schedule(0.08)
            }
            actionCount += 1
            railFocus = (buttons[i - 1], milliseconds() + 320)
            if AXUIElementPerformAction(buttons[i - 1], "AXPress" as CFString) != .success {
                rail = []
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
                    guard let self, active === self, self.valid(), !focused(self.control, self.win) else {
                        return
                    }
                    _ = self.receipt("accepted")
                }
            }
            return schedule(0.10)
        case AT_REVEAL, AT_BOUNDARY:
            guard i < page.items.count else { return finish("no-anchor") }
            target =
                Int(decision.kind) == AT_BOUNDARY ? (page.loader ?? page.items[i].node) : page.items[i].node
        case AT_UP, AT_DOWN:
            let down = Int(decision.kind) == AT_DOWN
            target = page.edge(down: down, alternate: false)
            if let prior = lastEdge, let node = target, CFEqual(prior, node),
                let alternate = page.edge(down: down, alternate: true)
            {
                target = alternate
            }
            lastEdge = target
        case AT_ARRIVED:
            // Only a verified arrival on two samples earns persistent trust.
            if let peer, originalPin == .fresh {
                guard valid(), peer.remember(replacing: false) else { return finish("trust-error") }
                originalPin = .known
            }
            return finish("revealed")
        case AT_TIMEOUT: return finish("timeout")
        case AT_STALLED: return finish("page-gap")
        case AT_AMBIGUOUS: return finish("ambiguous")
        case AT_CANCELLED: return finish("cancelled")
        default: return finish("no-anchor")
        }
        guard let node = target, valid() else { return finish("no-anchor") }
        actionCount += 1
        let status = AXUIElementPerformAction(node, "AXScrollToVisible" as CFString)
        if status == .invalidUIElement || status == .cannotComplete { return schedule(0.1) }
        guard status == .success else { return finish("no-scroll") }
        idleTicks = 0
        // Wait roughly one frame when traversing a live virtual list.
        // The core backs off independently on a repeated snapshot.
        schedule(0.016)
    }
}

var active: Request?
private var focusGeneration: UInt64 = 0
// Chromium can coalesce the next focus event with removal of the old
// request on Escape. Read the *current* focus briefly, without retaining
// any old route. A new request or window switch invalidates every retry.
func recheckAfterCancel(_ window: AX) {
    focusGeneration &+= 1
    let generation = focusGeneration
    for delay in [0.12, 0.35, 0.65, 1.05, 1.65] {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            guard generation == focusGeneration, active == nil, !joining else { return }
            guard foreground(), let win = element(root, "AXFocusedWindow"), CFEqual(win, window) else {
                focusGeneration &+= 1
                return
            }
            autoreleasepool { handleFocus() }
        }
    }
}
func handleFocus() {
    if joining { return }
    if let job = active {
        if job.valid() || job.settling() { return }
        job.finish("cancelled")
    }
    guard foreground(), let control = element(root, "AXFocusedUIElement"),
        let win = element(root, "AXFocusedWindow")
    else { return }
    guard role(control) == "AXButton" else { return }
    let fields = classes(control)
    if fields.first?.hasPrefix("atjoin2-") == true { return enrollment(fields, control, win) }
    guard fields.first?.hasPrefix("atv1-") == true else { return }
    guard let (wire, nonce, peer) = signature(fields) else {
        log("invalid-signature")
        return
    }
    guard nestedPanel(control, win), focused(control, win) else {
        log("inactive-panel")
        return
    }
    guard let job = Request(control, win, wire, nonce, peer) else { return }
    focusGeneration &+= 1
    active = job
    guard job.receipt("accepted") else {
        log("no-receipt")
        return job.finish("cancelled")
    }
    switch job.originalPin {
    case .changed: return job.finish("identity-changed")
    case .revoked: return job.finish("revoked")
    case .invalid: return job.finish("trust-error")
    case .fresh where !recentInput(): return job.finish("inactive")
    default: job.schedule(0.005)
    }
}
private var focusCheck: DispatchWorkItem?
func changed(_ observer: AXObserver, _ item: AX, _ name: CFString, _ data: UnsafeMutableRawPointer?) {
    // Chromium emits a transient AXWebArea before settling on the pressed
    // button. No move is made until the current focus has been rechecked.
    focusCheck?.cancel()
    focusCheck = nil
    let moving = active?.railFocus.map { milliseconds() < $0.1 } ?? false
    if !moving { autoreleasepool { handleFocus() } }
    // AX sometimes posts the event before the new button is readable.
    // Coalesce a burst and recheck once, never poll while idle.
    if moving || (active == nil && !joining && foreground()) {
        let check = DispatchWorkItem { autoreleasepool { handleFocus() } }
        focusCheck = check
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05, execute: check)
    }
}
func observe() {
    var ob: AXObserver?
    guard AXObserverCreate(pid, changed, &ob) == .success, let observer = ob else {
        die("observer-unavailable")
    }
    let note = "AXFocusedUIElementChanged" as CFString
    guard AXObserverAddNotification(observer, root, note, nil) == .success else {
        die("notification-unavailable")
    }
    let loop = CFRunLoopGetCurrent()
    CFRunLoopAddSource(loop, AXObserverGetRunLoopSource(observer), .defaultMode)
    var exiting = false
    let exitNow = {
        exiting = true
        CFRunLoopStop(loop)
    }
    let exitTimer =
        managed ? nil : Timer.scheduledTimer(withTimeInterval: remaining, repeats: false) { _ in exitNow() }
    let parent = managed ? DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .main) : nil
    parent?.setEventHandler(handler: exitNow)
    parent?.resume()
    let center = NSWorkspace.shared.notificationCenter
    let close = center.addObserver(
        forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main
    ) { event in
        if (event.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.processIdentifier
            == pid
        {
            exitNow()
        }
    }
    let pause = center.addObserver(
        forName: NSWorkspace.didDeactivateApplicationNotification, object: nil, queue: .main
    ) { _ in
        if !foreground() {
            focusGeneration &+= 1
            active?.finish("cancelled")
        }
    }
    let sources = [SIGINT, SIGTERM, SIGHUP].map { number -> DispatchSourceSignal in
        signal(number, SIG_IGN)
        let src = DispatchSource.makeSignalSource(signal: number, queue: .main)
        src.setEventHandler(handler: exitNow)
        src.resume()
        return src
    }
    let enhanced = "AXEnhancedUserInterface" as CFString
    let temporary = (attr(root, enhanced as String) as? Bool) == false
    if temporary { AXUIElementSetAttributeValue(root, enhanced, kCFBooleanTrue) }
    defer {
        focusCheck?.cancel()
        if let prompt, prompt.isRunning { prompt.terminate() }
        active?.finish("cancelled")
        exitTimer?.invalidate()
        parent?.cancel()
        center.removeObserver(close)
        center.removeObserver(pause)
        for src in sources { src.cancel() }
        AXObserverRemoveNotification(observer, root, note)
        CFRunLoopRemoveSource(loop, AXObserverGetRunLoopSource(observer), .defaultMode)
        if temporary && attr(root, enhanced as String) as? Bool == true {
            AXUIElementSetAttributeValue(root, enhanced, kCFBooleanFalse)
        }
    }
    log("ready")
    while !exiting {
        let result = CFRunLoopRunInMode(.defaultMode, 3600, false)
        if result == .finished { break }
    }
}
observe()
log("stopped")
