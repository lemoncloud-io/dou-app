import os
import UIKit

@objc(ShareViewController)
final class ShareViewController: UIViewController {
    private typealias Core = ShareIntakeCore

    /// Steps only, never what was shared.
    private static let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "ChaticShareExtension", category: "share")

    /// Why the sheet stays open instead of handing the share to the app.
    private enum Failure: String {
        /// The share is in the inbox, but the app could not be opened on it.
        case cannotOpen = "share.cannotOpen"
        /// The share could not be written where the app reads it.
        case cannotSave = "share.cannotSave"
        /// Nothing the other app handed over is something Dou can send.
        case nothing = "share.nothing"
    }

    private let spinner = UIActivityIndicatorView(style: .large)
    private let message = UILabel()
    private let done = UIButton(type: .system)
    private var started = false
    private var share: Share?
    private var inboxEntry: URL?
    private var credential: ShareIntakeCore.Credential?
    private var uploads: [ShareSendCore.Upload] = []
    private weak var composer: ShareComposerViewController?
    private let card = UIViewController()
    private static let touchableClear = UIColor.black.withAlphaComponent(0.01)
    private var closing = false

    override init(nibName: String?, bundle: Bundle?) {
        super.init(nibName: nibName, bundle: bundle)
        modalPresentationStyle = .overFullScreen
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        modalPresentationStyle = .overFullScreen
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.touchableClear
        isModalInPresentation = true
        let style = Self.interfaceStyle()
        overrideUserInterfaceStyle = style
        card.overrideUserInterfaceStyle = style
        card.view.backgroundColor = ShareTheme.background
        card.view.tintColor = ShareTheme.foreground
        card.modalPresentationStyle = .pageSheet
        if let sheet = card.sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.prefersGrabberVisible = true
            sheet.preferredCornerRadius = ShareTheme.sheetRadius
            sheet.prefersScrollingExpandsWhenScrolledToEdge = true
            sheet.prefersEdgeAttachedInCompactHeight = true
            sheet.largestUndimmedDetentIdentifier = .large
            sheet.delegate = self
        }
        view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapOutside)))
        spinner.color = ShareTheme.description
        spinner.startAnimating()
        message.font = ShareTheme.font(16)
        message.textColor = ShareTheme.foreground
        message.numberOfLines = 0
        message.textAlignment = .center
        message.isHidden = true
        done.setTitle(NSLocalizedString("share.done", comment: "Closes the share sheet"), for: .normal)
        done.isHidden = true
        done.addTarget(self, action: #selector(finish), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [spinner, message, done])
        stack.axis = .vertical
        stack.spacing = 16
        stack.alignment = .center
        stack.translatesAutoresizingMaskIntoConstraints = false
        card.view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: card.view.topAnchor, constant: 72),
            stack.leadingAnchor.constraint(equalTo: card.view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: card.view.layoutMarginsGuide.trailingAnchor),
        ])
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        hideSystemSheet()
    }

    private func hideSystemSheet() {
        var inner: UIView = view
        while let outer = inner.superview, !(outer is UIWindow) {
            outer.backgroundColor = .clear
            for sibling in outer.subviews where sibling !== inner { sibling.isHidden = true }
            inner = outer
        }
    }

    @objc private func tapOutside() {
        guard !closing, !card.isModalInPresentation else { return }
        discard()
        finish()
    }

    private static func interfaceStyle() -> UIUserInterfaceStyle {
        guard let host = Bundle.main.object(forInfoDictionaryKey: "HostBundleIdentifier") as? String,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Core.appGroup)
        else { return .unspecified }
        switch Core.readTheme(in: container, host: host) {
        case .light: return .light
        case .dark: return .dark
        case .system, nil: return .unspecified
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !started else { return }
        started = true
        present(card, animated: true)
        Task { await receive() }
    }

    // MARK: - Receive

    private func receive() async {
        guard let host = Bundle.main.object(forInfoDictionaryKey: "HostBundleIdentifier") as? String,
              let scheme = Bundle.main.object(forInfoDictionaryKey: "HostURLScheme") as? String,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Core.appGroup)
        else {
            Self.log.error("no host bundle id, scheme or App Group container")
            return show(.cannotSave)
        }

        let id = UUID().uuidString.lowercased()
        let folder = container
            .appendingPathComponent("ShareIntake", isDirectory: true)
            .appendingPathComponent(host, isDirectory: true)
            .appendingPathComponent(id, isDirectory: true)
        inboxEntry = folder
        var manifest = Core.Manifest()
        var texts: [String] = []

        let inputItems = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = inputItems.flatMap { $0.attachments ?? [] }
        for provider in providers {
            guard !closing else { return discard() }
            switch Core.content(of: provider.registeredTypeIdentifiers) {
            case let .text(type):
                if let text = await SharedItems.loadText(provider, type: type) {
                    texts.append(text)
                } else {
                    // Offered as text but not readable as one: named as not sent rather than dropped.
                    manifest.refused.append(.init(name: provider.suggestedName ?? "text", kind: Core.ItemKind.file.rawValue, reason: "unreadable"))
                }
            case let .file(kind, types):
                let fallback = provider.suggestedName ?? kind.rawValue
                if manifest.items.count >= Core.itemMax {
                    manifest.refused.append(.init(name: fallback, kind: kind.rawValue, reason: "unsupported"))
                    continue
                }
                let slot = folder.appendingPathComponent(String(manifest.items.count), isDirectory: true)
                if let item = await SharedItems.copy(provider, types: types, into: slot) {
                    manifest.items.append(item)
                } else {
                    manifest.refused.append(.init(name: fallback, kind: kind.rawValue, reason: "unreadable"))
                }
            case .none:
                manifest.refused.append(.init(name: provider.suggestedName ?? "file", kind: Core.ItemKind.file.rawValue, reason: "unsupported"))
            }
        }
        if texts.isEmpty {
            // Some apps put a post or a note on the item itself, with no text attachment. Only then:
            // beside a shared link it is usually the page's title, which the link already says.
            texts = inputItems.compactMap { Core.sharedText($0.attributedContentText?.string) }
        }
        manifest.text = texts.isEmpty ? nil : texts.joined(separator: "\n")

        guard !closing else { return discard() }
        guard !manifest.items.isEmpty || !manifest.refused.isEmpty || manifest.text != nil else {
            Self.log.info("nothing to share in \(inputItems.count) items")
            return show(.nothing)
        }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            // Written last: the app reads a share only once its manifest exists.
            try JSONEncoder().encode(manifest).write(to: folder.appendingPathComponent(Core.manifestFileName), options: .atomic)
        } catch {
            Self.log.error("writing the share failed: \(error.localizedDescription, privacy: .public)")
            try? FileManager.default.removeItem(at: folder)
            return show(.cannotSave)
        }

        let share = Share(id: id, scheme: scheme, host: host, container: container, folder: folder, manifest: manifest)
        self.share = share
        switch await gate(share) {
        case let .compose(input, credential): await MainActor.run { showComposer(input, credential) }
        case let .app(why): handOff(why: why)
        }
    }

    private struct Share {
        let id: String
        let scheme: String
        let host: String
        let container: URL
        let folder: URL
        var manifest: Core.Manifest
    }

    private enum Gate {
        case compose(ShareComposerInput, ShareIntakeCore.Credential)
        case app(ShareSendCore.Fallback?)
    }

    private func gate(_ share: Share) async -> Gate {
        let snapshotFile = Core.destinationsFolder(in: share.container, host: share.host).appendingPathComponent(Core.snapshotFileName)
        guard let group = Bundle.main.object(forInfoDictionaryKey: Core.keychainGroupInfoKey) as? String,
              let data = try? Data(contentsOf: snapshotFile),
              let snapshot = Core.readSnapshot(data), Core.isFresh(snapshot), !snapshot.rooms.isEmpty,
              let secret = ShareCredentialKeychain.read(service: Core.credentialService(host: share.host), group: group),
              let credential = Core.readCredential(secret), Core.credentialMatches(credential, snapshot)
        else {
            Self.log.info("no usable room list or credential; handing the share to the app")
            return .app(nil)
        }
        var candidates: [ShareSendCore.Candidate] = []
        for item in share.manifest.items {
            guard let file = Core.itemFile(item.path, in: share.folder) else { return .app(nil) }
            let size = ((try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? NSNumber)?.int64Value ?? 0
            candidates.append(.init(path: item.path, name: item.name, size: size))
        }
        switch ShareSendCore.plan(candidates, refused: share.manifest.refused.count) {
        case let .app(why):
            Self.log.info("the share needs the app: \(why?.rawValue ?? "format", privacy: .public)")
            return .app(why)
        case var .direct(uploads):
            guard !uploads.isEmpty || share.manifest.text != nil else { return .app(nil) }
            for index in uploads.indices where uploads[index].kind == .image {
                guard let file = Core.itemFile(uploads[index].path, in: share.folder) else { continue }
                if let size = ShareMedia.pixelSize(at: file) {
                    uploads[index].width = size.width
                    uploads[index].height = size.height
                }
                if ShareSendCore.wantsThumbnail(uploads[index]) {
                    let path = "\(uploads[index].path.split(separator: "/")[0])/\(Self.thumbnailName)"
                    if let target = Core.itemFile(path, in: share.folder),
                       let thumbnail = ShareMedia.writeThumbnail(of: file, to: target) {
                        uploads[index].thumbnail = ShareSendCore.Thumbnail(path: path, size: thumbnail.size, width: thumbnail.width, height: thumbnail.height)
                    }
                }
            }
            let input = ShareComposerInput(
                placeName: snapshot.placeName,
                rooms: snapshot.rooms,
                uploads: uploads,
                folder: share.folder,
                text: share.manifest.text
            )
            return .compose(input, credential)
        }
    }

    private static let thumbnailName = ".share-thumbnail.jpg"

    private func showComposer(_ input: ShareComposerInput, _ credential: ShareIntakeCore.Credential) {
        guard !closing else { return discard() }
        self.credential = credential
        uploads = input.uploads
        let composer = ShareComposerViewController(input: input)
        composer.delegate = self
        card.addChild(composer)
        composer.view.frame = card.view.bounds
        composer.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        card.view.addSubview(composer.view)
        composer.didMove(toParent: card)
        self.composer = composer
    }

    private func handOff(why: ShareSendCore.Fallback?, to: [String] = [], sent: [String] = []) {
        guard let share,
              let url = ShareSendCore.handoffURL(scheme: share.scheme, id: share.id, why: why, to: to, sent: sent)
        else { return show(.cannotOpen) }
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.closing else { return }
            self.card.isModalInPresentation = true
            self.openHost(url) { [weak self] opened in
                DispatchQueue.main.async {
                    if opened { self?.finish() } else {
                        Self.log.error("the app could not be opened on the share")
                        self?.show(.cannotOpen)
                    }
                }
            }
        }
    }

    private func keepMessage(_ content: String, in share: Share) {
        var manifest = share.manifest
        manifest.text = content.isEmpty ? nil : content
        guard let data = try? JSONEncoder().encode(manifest) else { return }
        try? data.write(to: share.folder.appendingPathComponent(Core.manifestFileName), options: .atomic)
    }

    private func discard() {
        if let inboxEntry { try? FileManager.default.removeItem(at: inboxEntry) }
    }

    // MARK: - Open the app

    /// An extension may not call `UIApplication.open`; the application object is reached through the
    /// responder chain instead and asked by selector. `completion(false)` when there is none.
    private func openHost(_ url: URL, completion: @escaping (Bool) -> Void) {
        typealias Open = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, (@convention(block) (Bool) -> Void)?) -> Void
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            if current is UIApplication, current.responds(to: selector), let method = current.method(for: selector) {
                let open = unsafeBitCast(method, to: Open.self)
                open(current, selector, url as NSURL, NSDictionary(), { opened in completion(opened) })
                return
            }
            responder = current.next
        }
        completion(false)
    }

    // MARK: - Finish

    private func show(_ failure: Failure) {
        DispatchQueue.main.async {
            if let composer = self.composer {
                composer.willMove(toParent: nil)
                composer.view.removeFromSuperview()
                composer.removeFromParent()
            }
            self.card.isModalInPresentation = false
            self.message.text = NSLocalizedString(failure.rawValue, comment: "Why the share sheet did not hand the share to the app")
            self.spinner.stopAnimating()
            self.message.isHidden = false
            self.done.isHidden = false
        }
    }

    @objc private func finish() {
        guard !closing else { return }
        closing = true
        guard card.presentingViewController != nil else {
            extensionContext?.completeRequest(returningItems: nil)
            return
        }
        card.dismiss(animated: true) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
    }
}

extension ShareViewController: UISheetPresentationControllerDelegate {
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        guard !closing else { return }
        closing = true
        discard()
        extensionContext?.completeRequest(returningItems: nil)
    }
}

extension ShareViewController: ShareComposerDelegate {
    func composer(_ composer: ShareComposerViewController, switchPlaceKeeping message: String) {
        guard let share else { return }
        keepMessage(ShareSendCore.caption(message), in: share)
        card.isModalInPresentation = true
        handOff(why: nil)
    }

    func composer(_ composer: ShareComposerViewController, send rooms: [ShareIntakeCore.Snapshot.Room], message: String) {
        guard let credential, let share else { return handOff(why: nil, to: rooms.map(\.id)) }
        let uploads = self.uploads
        let content = ShareSendCore.caption(message)
        card.isModalInPresentation = true
        let total = max(uploads.reduce(Int64(0)) { $0 + $1.size } * Int64(rooms.count), 1)
        Task {
            let sender = ShareSender(credential: credential, folder: share.folder)
            var sent: [String] = []
            let tally = ProgressTally()
            let report: (Int64) -> Void = { delta in
                DispatchQueue.main.async {
                    tally.bytes += delta
                    composer.setProgress(Float(tally.bytes) / Float(total))
                }
            }
            do {
                try await sender.connect()
                for room in rooms {
                    try await sender.send(to: room.id, uploads: uploads, content: content, progress: report)
                    sent.append(room.id)
                    await MainActor.run { composer.setStatus(room.id, sent: true) }
                }
                await sender.close()
                Self.log.info("sent to \(sent.count) rooms from the share sheet")
                await MainActor.run { composer.setProgress(1) }
                discard()
                try? await Task.sleep(nanoseconds: 700_000_000)
                await MainActor.run { self.finish() }
            } catch {
                await sender.close()
                let why: ShareSendCore.Fallback = (error as? ShareSendError) == .auth ? .auth : .partial
                if why == .auth, let group = Bundle.main.object(forInfoDictionaryKey: Core.keychainGroupInfoKey) as? String {
                    ShareCredentialKeychain.delete(service: Core.credentialService(host: share.host), group: group)
                }
                Self.log.error("handing the share to the app after \(sent.count) of \(rooms.count) rooms: \(why.rawValue, privacy: .public)")
                keepMessage(content, in: share)
                await MainActor.run {
                    rooms.filter { !sent.contains($0.id) }.forEach { composer.setStatus($0.id, sent: false) }
                }
                handOff(why: why, to: rooms.map(\.id), sent: sent)
            }
        }
    }
}

private final class ProgressTally {
    var bytes: Int64 = 0
}

/// Reading what the other app shared, away from the screen: each provider's callback runs on a queue of
/// its own. What an item is taken as and the name it is kept under are `ShareIntakeCore`'s.
private enum SharedItems {
    static func loadText(_ provider: NSItemProvider, type: String) async -> String? {
        await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type, options: nil) { item, _ in
                continuation.resume(returning: ShareIntakeCore.sharedText(item))
            }
        }
    }

    /// Copies the first of `types` the provider hands over into `slot`. The file a provider hands over
    /// is deleted as soon as its callback returns, so the copy is made inside it.
    static func copy(_ provider: NSItemProvider, types: [String], into slot: URL) async -> ShareIntakeCore.Manifest.Item? {
        let suggested = provider.suggestedName
        for type in types {
            let item: ShareIntakeCore.Manifest.Item? = await withCheckedContinuation { continuation in
                provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                    guard let url else { return continuation.resume(returning: nil) }
                    let name = ShareIntakeCore.fileName(suggested: suggested, loadedName: url.lastPathComponent, type: type)
                    let target = slot.appendingPathComponent(name)
                    do {
                        try FileManager.default.createDirectory(at: slot, withIntermediateDirectories: true)
                        try FileManager.default.copyItem(at: url, to: target)
                        continuation.resume(returning: .init(path: "\(slot.lastPathComponent)/\(name)", name: name, type: type))
                    } catch {
                        try? FileManager.default.removeItem(at: slot)
                        continuation.resume(returning: nil)
                    }
                }
            }
            if let item { return item }
        }
        return nil
    }
}
