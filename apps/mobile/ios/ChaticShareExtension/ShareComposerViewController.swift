import ImageIO
import UIKit

struct ShareComposerInput {
    let placeName: String
    let rooms: [ShareIntakeCore.Snapshot.Room]
    let uploads: [ShareSendCore.Upload]
    let folder: URL
    let text: String?
}

protocol ShareComposerDelegate: AnyObject {
    func composer(_ composer: ShareComposerViewController, send rooms: [ShareIntakeCore.Snapshot.Room], message: String)
    func composer(_ composer: ShareComposerViewController, switchPlaceKeeping message: String)
}

final class ShareComposerViewController: UIViewController {
    private typealias Room = ShareIntakeCore.Snapshot.Room
    private typealias Core = ShareSendCore

    private enum Filter: Int, CaseIterable {
        case all, groups, direct

        var key: String {
            switch self {
            case .all: return "share.filterAll"
            case .groups: return "share.filterGroups"
            case .direct: return "share.filterDirect"
            }
        }

        func admits(_ room: ShareIntakeCore.Snapshot.Room) -> Bool {
            switch self {
            case .all: return true
            case .groups: return room.kind == "group"
            case .direct: return room.kind == "dm"
            }
        }
    }

    private enum Mark {
        case pending, sent, failed
    }

    weak var delegate: ShareComposerDelegate?

    private let input: ShareComposerInput
    private var picked: [String] = []
    private var filter = Filter.all
    private var query = ""
    private var visible: [Room]
    private var marks: [String: Mark] = [:]
    private var sending = false
    private let avatars = NSCache<NSString, UIImage>()
    private var loadingAvatars: Set<String> = []

    private let placeButton = UIButton(type: .system)
    private let search = UITextField()
    private var chips: [UIButton] = []
    private let table = UITableView(frame: .zero, style: .plain)
    private let bar = UIView()
    private let shortcut = UIStackView()
    private let compose = UIStackView()
    private let messageField = UITextField()
    private let sendButton = UIButton(type: .system)
    private let progress = UIStackView()
    private let progressBar = UIProgressView(progressViewStyle: .default)
    private let toast = PaddedLabel()
    private let selection = UISelectionFeedbackGenerator()
    private let notice = UINotificationFeedbackGenerator()

    private var selfRoom: Room? { input.rooms.first { $0.kind == "self" } }

    init(input: ShareComposerInput) {
        self.input = input
        visible = input.rooms
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = ShareTheme.background
        view.tintColor = ShareTheme.foreground
        buildPlace()
        buildSearch()
        buildChips()
        buildList()
        buildBar()
        layout()
        refreshBar()
    }

    private func buildPlace() {
        var config = UIButton.Configuration.plain()
        config.title = input.placeName.isEmpty ? text("share.switchPlace") : input.placeName
        config.image = UIImage(systemName: "chevron.down", withConfiguration: UIImage.SymbolConfiguration(pointSize: 13, weight: .bold))
        config.imagePlacement = .trailing
        config.imagePadding = 6
        config.contentInsets = .zero
        config.baseForegroundColor = ShareTheme.foreground
        config.titleLineBreakMode = .byTruncatingTail
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var next = attributes
            next.font = ShareTheme.font(18, .bold)
            return next
        }
        placeButton.configuration = config
        placeButton.contentHorizontalAlignment = .leading
        placeButton.addTarget(self, action: #selector(switchPlace), for: .touchUpInside)
        placeButton.accessibilityIdentifier = "share.switchPlace"
        placeButton.accessibilityHint = text("share.switchPlaceHint")
    }

    @objc private func switchPlace() {
        guard !sending else { return }
        selection.selectionChanged()
        delegate?.composer(self, switchPlaceKeeping: messageField.text ?? "")
    }

    private func buildSearch() {
        search.attributedPlaceholder = NSAttributedString(
            string: String(format: text("share.searchIn"), input.placeName),
            attributes: [.foregroundColor: ShareTheme.description]
        )
        search.font = ShareTheme.font(16, .medium)
        search.textColor = ShareTheme.foreground
        search.backgroundColor = ShareTheme.muted
        search.layer.cornerRadius = 22
        search.clearButtonMode = .whileEditing
        let glass = UIImageView(image: UIImage(systemName: "magnifyingglass", withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .semibold)))
        glass.tintColor = ShareTheme.foreground
        glass.translatesAutoresizingMaskIntoConstraints = false
        let lead = UIView()
        lead.addSubview(glass)
        NSLayoutConstraint.activate([
            lead.widthAnchor.constraint(equalToConstant: 44),
            lead.heightAnchor.constraint(equalToConstant: 44),
            glass.centerYAnchor.constraint(equalTo: lead.centerYAnchor),
            glass.leadingAnchor.constraint(equalTo: lead.leadingAnchor, constant: 16),
        ])
        search.leftView = lead
        search.leftViewMode = .always
        search.delegate = self
        search.returnKeyType = .search
        search.addTarget(self, action: #selector(searchChanged), for: .editingChanged)
        search.accessibilityIdentifier = "share.search"
    }

    private func buildChips() {
        chips = Filter.allCases.map { filter in
            var config = UIButton.Configuration.filled()
            config.cornerStyle = .capsule
            config.contentInsets = NSDirectionalEdgeInsets(top: 7, leading: 14, bottom: 7, trailing: 14)
            config.title = text(filter.key)
            config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
                var next = attributes
                next.font = ShareTheme.font(14, .medium)
                return next
            }
            let button = UIButton(configuration: config)
            button.tag = filter.rawValue
            button.addTarget(self, action: #selector(chipTapped(_:)), for: .touchUpInside)
            button.accessibilityIdentifier = "share.filter.\(filter.rawValue)"
            return button
        }
        styleChips()
    }

    private func styleChips() {
        for button in chips {
            let on = button.tag == filter.rawValue
            var config = button.configuration
            config?.baseBackgroundColor = on ? ShareTheme.brand : ShareTheme.muted
            config?.baseForegroundColor = on ? ShareTheme.brandForeground : ShareTheme.foreground
            button.configuration = config
            button.accessibilityTraits = on ? [.button, .selected] : .button
        }
    }

    private func buildList() {
        table.dataSource = self
        table.delegate = self
        table.rowHeight = 66
        table.backgroundColor = ShareTheme.background
        table.separatorStyle = .none
        table.keyboardDismissMode = .onDrag
        table.register(RoomCell.self, forCellReuseIdentifier: RoomCell.id)
    }

    private func buildBar() {
        let me = UIButton(type: .system)
        var config = UIButton.Configuration.plain()
        config.image = RoomCell.placeholderAvatar(kind: "self", side: 48)
        config.imagePlacement = .top
        config.imagePadding = 6
        config.contentInsets = .zero
        config.cornerStyle = .fixed
        config.background.cornerRadius = 0
        config.title = text("share.myChat")
        config.baseForegroundColor = ShareTheme.foreground
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var next = attributes
            next.font = ShareTheme.font(13, .medium)
            return next
        }
        me.configuration = config
        me.addTarget(self, action: #selector(sendToSelf), for: .touchUpInside)
        me.accessibilityIdentifier = "share.myChat"
        shortcut.addArrangedSubview(me)
        shortcut.addArrangedSubview(UIView())
        shortcut.alignment = .center

        messageField.attributedPlaceholder = NSAttributedString(
            string: text("share.messagePlaceholder"),
            attributes: [.foregroundColor: ShareTheme.placeholder]
        )
        messageField.text = input.text
        messageField.font = ShareTheme.font(15)
        messageField.textColor = ShareTheme.foreground
        messageField.tintColor = ShareTheme.foreground
        messageField.borderStyle = .none
        messageField.backgroundColor = ShareTheme.muted
        messageField.layer.cornerRadius = ShareTheme.fieldRadius
        messageField.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 16, height: 1))
        messageField.leftViewMode = .always
        messageField.delegate = self
        messageField.returnKeyType = .send
        messageField.accessibilityIdentifier = "share.message"

        var send = UIButton.Configuration.filled()
        send.cornerStyle = .fixed
        send.background.cornerRadius = ShareTheme.fieldRadius
        send.baseBackgroundColor = ShareTheme.primary
        send.baseForegroundColor = ShareTheme.primaryForeground
        send.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 18, bottom: 0, trailing: 18)
        send.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var next = attributes
            next.font = ShareTheme.font(16, .semibold)
            return next
        }
        sendButton.configuration = send
        sendButton.addTarget(self, action: #selector(sendPicked), for: .touchUpInside)
        sendButton.accessibilityIdentifier = "share.send"
        sendButton.setContentHuggingPriority(.required, for: .horizontal)
        sendButton.setContentCompressionResistancePriority(.required, for: .horizontal)

        if let preview = preview() { compose.addArrangedSubview(preview) }
        compose.addArrangedSubview(messageField)
        compose.addArrangedSubview(sendButton)
        compose.spacing = 10
        compose.alignment = .center

        let heading = UILabel()
        heading.text = text("share.sending")
        heading.font = ShareTheme.font(14, .medium)
        heading.textColor = ShareTheme.description
        progressBar.progressTintColor = ShareTheme.mainAccent
        progressBar.trackTintColor = ShareTheme.muted
        progress.addArrangedSubview(heading)
        progress.addArrangedSubview(progressBar)
        progress.axis = .vertical
        progress.spacing = 10
    }

    private func preview() -> UIView? {
        guard let first = input.uploads.first else { return nil }
        let box = UIImageView()
        box.backgroundColor = ShareTheme.muted
        box.contentMode = .scaleAspectFill
        box.tintColor = ShareTheme.description
        box.layer.cornerRadius = 8
        box.clipsToBounds = true
        box.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([box.widthAnchor.constraint(equalToConstant: 48), box.heightAnchor.constraint(equalToConstant: 48)])
        if first.kind == .image, let file = ShareIntakeCore.itemFile(first.path, in: input.folder) {
            DispatchQueue.global(qos: .userInitiated).async {
                let thumbnail = ShareMedia.image(at: file, side: 120)
                DispatchQueue.main.async { box.image = thumbnail }
            }
        } else {
            box.image = UIImage(systemName: "doc")
            box.contentMode = .center
        }
        guard input.uploads.count > 1 else { return box }
        let count = UILabel()
        count.text = "\(input.uploads.count)"
        count.font = .systemFont(ofSize: 11, weight: .semibold)
        count.textColor = .white
        count.backgroundColor = .black.withAlphaComponent(0.55)
        count.textAlignment = .center
        count.layer.cornerRadius = 8
        count.clipsToBounds = true
        count.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(count)
        NSLayoutConstraint.activate([
            count.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -2),
            count.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -2),
            count.heightAnchor.constraint(equalToConstant: 16),
            count.widthAnchor.constraint(greaterThanOrEqualToConstant: 16),
        ])
        return box
    }

    private func layout() {
        let chipRow = UIStackView(arrangedSubviews: chips + [UIView()])
        chipRow.spacing = 8
        let top = UIStackView(arrangedSubviews: [placeButton, search, chipRow])
        top.axis = .vertical
        top.spacing = 14
        top.translatesAutoresizingMaskIntoConstraints = false
        table.translatesAutoresizingMaskIntoConstraints = false
        bar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(table)
        view.addSubview(top)
        view.addSubview(bar)

        let content = UIStackView(arrangedSubviews: [shortcut, compose, progress])
        content.axis = .vertical
        content.translatesAutoresizingMaskIntoConstraints = false
        bar.backgroundColor = ShareTheme.background
        bar.addSubview(content)
        let line = UIView()
        line.backgroundColor = ShareTheme.border
        line.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(line)

        let guide = view.layoutMarginsGuide
        NSLayoutConstraint.activate([
            top.topAnchor.constraint(equalTo: view.topAnchor, constant: 24),
            top.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            top.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            search.heightAnchor.constraint(equalToConstant: 44),
            table.topAnchor.constraint(equalTo: top.bottomAnchor, constant: 10),
            table.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            table.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            table.bottomAnchor.constraint(equalTo: bar.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            line.topAnchor.constraint(equalTo: bar.topAnchor),
            line.leadingAnchor.constraint(equalTo: bar.leadingAnchor),
            line.trailingAnchor.constraint(equalTo: bar.trailingAnchor),
            line.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
            content.topAnchor.constraint(equalTo: bar.topAnchor, constant: 12),
            content.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            content.bottomAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8),
            content.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor, constant: -10),
            messageField.heightAnchor.constraint(equalToConstant: 48),
            sendButton.heightAnchor.constraint(equalToConstant: 48),
        ])
        toast.text = String(format: text("share.limit"), Core.roomMax)
        toast.font = ShareTheme.font(14, .medium)
        toast.textColor = ShareTheme.toastForeground
        toast.backgroundColor = ShareTheme.toast
        toast.layer.cornerRadius = 12
        toast.clipsToBounds = true
        toast.alpha = 0
        toast.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(toast)
        NSLayoutConstraint.activate([
            toast.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            toast.bottomAnchor.constraint(equalTo: bar.topAnchor, constant: -12),
        ])
        let rest = content.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8)
        rest.priority = .defaultHigh
        rest.isActive = true
    }

    private func refreshBar() {
        reveal(shortcut, !sending && picked.isEmpty && selfRoom != nil)
        reveal(compose, !sending && !picked.isEmpty)
        reveal(progress, sending)
        reveal(bar, sending || !picked.isEmpty || selfRoom != nil)
        var config = sendButton.configuration
        config?.title = String(format: text("share.sendCount"), picked.count)
        sendButton.configuration = config
    }

    private func reveal(_ view: UIView, _ shown: Bool) {
        if view.isHidden == shown { view.isHidden = !shown }
        view.alpha = shown ? 1 : 0
    }

    private func applyFilter() {
        visible = Core.filter(input.rooms, query: query).filter(filter.admits)
        table.reloadData()
    }

    private func expand() {
        guard let sheet = parent?.sheetPresentationController ?? sheetPresentationController,
              sheet.selectedDetentIdentifier != .large
        else { return }
        sheet.animateChanges { sheet.selectedDetentIdentifier = .large }
    }

    private func text(_ key: String) -> String {
        NSLocalizedString(key, comment: "Share sheet composer")
    }

    @objc private func searchChanged() {
        query = search.text ?? ""
        applyFilter()
    }

    @objc private func chipTapped(_ sender: UIButton) {
        guard let next = Filter(rawValue: sender.tag), next != filter else { return }
        filter = next
        selection.selectionChanged()
        styleChips()
        applyFilter()
    }

    @objc private func sendToSelf() {
        guard let selfRoom else { return }
        picked = [selfRoom.id]
        start(message: input.text ?? "")
    }

    @objc private func sendPicked() {
        start(message: messageField.text ?? "")
    }

    private func start(message: String) {
        let rooms = picked.compactMap { id in input.rooms.first { $0.id == id } }
        guard !rooms.isEmpty, !sending else { return }
        guard !input.uploads.isEmpty || !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            notice.notificationOccurred(.warning)
            messageField.becomeFirstResponder()
            return
        }
        view.endEditing(true)
        notice.notificationOccurred(.success)
        sending = true
        rooms.forEach { marks[$0.id] = .pending }
        search.isEnabled = false
        placeButton.isEnabled = false
        chips.forEach { $0.isEnabled = false }
        table.reloadData()
        UIView.animate(withDuration: 0.2) { self.refreshBar() }
        delegate?.composer(self, send: rooms, message: message)
    }

    func setProgress(_ fraction: Float) {
        progressBar.setProgress(fraction, animated: true)
    }

    func setStatus(_ roomId: String, sent: Bool) {
        marks[roomId] = sent ? .sent : .failed
        if let row = visible.firstIndex(where: { $0.id == roomId }) {
            table.reloadRows(at: [IndexPath(row: row, section: 0)], with: .none)
        }
    }

    private func shake(_ view: UIView?) {
        let animation = CAKeyframeAnimation(keyPath: "transform.translation.x")
        animation.values = [0, -8, 8, -5, 5, 0]
        animation.duration = 0.3
        view?.layer.add(animation, forKey: "shake")
    }

    private func showToast() {
        toast.layer.removeAllAnimations()
        UIView.animate(withDuration: 0.2, animations: { self.toast.alpha = 1 }) { _ in
            UIView.animate(withDuration: 0.3, delay: 1.6, options: [.beginFromCurrentState], animations: { self.toast.alpha = 0 })
        }
    }

    private func loadAvatar(_ room: Room) {
        guard avatars.object(forKey: room.id as NSString) == nil, !loadingAvatars.contains(room.id),
              let raw = room.avatarUrl, let url = URL(string: raw), url.scheme == "https"
        else { return }
        loadingAvatars.insert(room.id)
        let side = Int(RoomCell.avatarSide * UIScreen.main.scale)
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            let image = data.flatMap { ShareMedia.image(data: $0, side: side) }
            DispatchQueue.main.async {
                guard let self, let image else { return }
                self.avatars.setObject(image, forKey: room.id as NSString)
                if let row = self.visible.firstIndex(where: { $0.id == room.id }) {
                    self.table.reloadRows(at: [IndexPath(row: row, section: 0)], with: .none)
                }
            }
        }.resume()
    }

    private func accessory(for room: Room) -> RoomCell.Accessory {
        switch marks[room.id] {
        case .pending: return .pending
        case .sent: return .sent
        case .failed: return .failed
        case nil: return sending ? .hidden : picked.contains(room.id) ? .on : .off
        }
    }
}

extension ShareComposerViewController: UITableViewDataSource, UITableViewDelegate {
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        visible.count
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let room = visible[indexPath.row]
        let cell = tableView.dequeueReusableCell(withIdentifier: RoomCell.id, for: indexPath)
        if let cell = cell as? RoomCell {
            cell.show(
                room: room,
                subtitle: room.kind == "self" ? text("share.myChat") : nil,
                avatar: avatars.object(forKey: room.id as NSString),
                accessory: accessory(for: room)
            )
        }
        cell.accessibilityIdentifier = "share.room.\(room.id)"
        loadAvatar(room)
        return cell
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: false)
        guard !sending else { return }
        let room = visible[indexPath.row]
        switch Core.toggle(picked, id: room.id) {
        case let .picked(next):
            picked = next
            selection.selectionChanged()
            tableView.reloadRows(at: [indexPath], with: .none)
        case .full:
            notice.notificationOccurred(.warning)
            shake(tableView.cellForRow(at: indexPath))
            shake(sendButton)
            showToast()
            return
        }
        UIView.animate(withDuration: 0.2) { self.refreshBar() }
    }
}

extension ShareComposerViewController: UITextFieldDelegate {
    func textFieldDidBeginEditing(_ textField: UITextField) {
        expand()
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        if textField === messageField {
            sendPicked()
        } else {
            textField.resignFirstResponder()
        }
        return true
    }
}

private final class RoomCell: UITableViewCell {
    static let id = "room"
    static let avatarSide: CGFloat = 42

    enum Accessory {
        case off, on, pending, sent, failed, hidden
    }

    private let avatar = UIImageView()
    private let title = UILabel()
    private let subtitle = UILabel()
    private let box = UIView()
    private let check = UIImageView()
    private let spinner = UIActivityIndicatorView(style: .medium)

    private static var placeholders: [String: UIImage] = [:]

    static func placeholderAvatar(kind: String, side: CGFloat) -> UIImage {
        let key = "\(kind == "group" ? "group" : "person")-\(side)"
        if let kept = placeholders[key] { return kept }
        let image = makePlaceholder(kind: kind, side: side)
        placeholders[key] = image
        return image
    }

    private static func makePlaceholder(kind: String, side: CGFloat) -> UIImage {
        let asset = UIImageAsset()
        let scale = UITraitCollection(displayScale: UIScreen.main.scale)
        for style in [UIUserInterfaceStyle.light, .dark] {
            let traits = UITraitCollection(traitsFrom: [scale, UITraitCollection(userInterfaceStyle: style)])
            asset.register(drawPlaceholder(kind: kind, side: side, traits: traits), with: traits)
        }
        return asset.image(with: UITraitCollection(traitsFrom: [.current, scale]))
    }

    private static func drawPlaceholder(kind: String, side: CGFloat, traits: UITraitCollection) -> UIImage {
        let glyph = kind == "group" ? "person.2.fill" : "person.fill"
        let symbol = UIImage(systemName: glyph, withConfiguration: UIImage.SymbolConfiguration(pointSize: side * 0.42, weight: .semibold))
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: UIGraphicsImageRendererFormat(for: traits)).image { context in
            ShareTheme.brand.resolvedColor(with: traits).setFill()
            UIBezierPath(ovalIn: context.format.bounds).fill()
            if let symbol = symbol?.withTintColor(ShareTheme.brandForeground, renderingMode: .alwaysOriginal) {
                let size = symbol.size
                symbol.draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2))
            }
        }.withRenderingMode(.alwaysOriginal)
    }

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        selectionStyle = .none
        backgroundColor = ShareTheme.background
        avatar.clipsToBounds = true
        avatar.layer.cornerRadius = Self.avatarSide / 2
        avatar.contentMode = .scaleAspectFill
        title.font = ShareTheme.font(16, .medium)
        title.textColor = ShareTheme.foreground
        subtitle.font = ShareTheme.font(14)
        subtitle.textColor = ShareTheme.description
        box.layer.cornerRadius = 14
        box.layer.borderWidth = 1.5
        box.isUserInteractionEnabled = false
        check.contentMode = .center
        check.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(check)
        spinner.color = ShareTheme.description

        let labels = UIStackView(arrangedSubviews: [title, subtitle])
        labels.axis = .vertical
        labels.spacing = 1
        let row = UIStackView(arrangedSubviews: [avatar, labels, box, spinner])
        row.alignment = .center
        row.spacing = 12
        row.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(row)
        NSLayoutConstraint.activate([
            avatar.widthAnchor.constraint(equalToConstant: Self.avatarSide),
            avatar.heightAnchor.constraint(equalToConstant: Self.avatarSide),
            box.widthAnchor.constraint(equalToConstant: 28),
            box.heightAnchor.constraint(equalToConstant: 28),
            check.centerXAnchor.constraint(equalTo: box.centerXAnchor),
            check.centerYAnchor.constraint(equalTo: box.centerYAnchor),
            row.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 16),
            row.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -16),
            row.centerYAnchor.constraint(equalTo: contentView.centerYAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override func traitCollectionDidChange(_ previous: UITraitCollection?) {
        super.traitCollectionDidChange(previous)
        box.layer.borderColor = borderColor?.resolvedColor(with: traitCollection).cgColor
    }

    private var borderColor: UIColor?

    func show(room: ShareIntakeCore.Snapshot.Room, subtitle text: String?, avatar image: UIImage?, accessory: Accessory) {
        title.text = room.title
        subtitle.text = text
        subtitle.isHidden = text == nil
        avatar.image = image ?? Self.placeholderAvatar(kind: room.kind, side: Self.avatarSide)
        spinner.isHidden = accessory != .pending
        if accessory == .pending { spinner.startAnimating() } else { spinner.stopAnimating() }
        box.isHidden = accessory == .pending || accessory == .hidden
        let glyph = UIImage.SymbolConfiguration(pointSize: 13, weight: .heavy)
        switch accessory {
        case .off:
            paint(fill: .clear, border: ShareTheme.placeholder, symbol: nil, tint: nil)
        case .on, .sent:
            paint(fill: ShareTheme.primary, border: ShareTheme.primary, symbol: UIImage(systemName: "checkmark", withConfiguration: glyph), tint: ShareTheme.primaryForeground)
        case .failed:
            paint(fill: ShareTheme.destructive, border: ShareTheme.destructive, symbol: UIImage(systemName: "exclamationmark", withConfiguration: glyph), tint: .white)
        case .pending, .hidden:
            break
        }
        accessibilityTraits = accessory == .on ? [.button, .selected] : .button
    }

    private func paint(fill: UIColor, border: UIColor, symbol: UIImage?, tint: UIColor?) {
        box.backgroundColor = fill
        borderColor = border
        box.layer.borderColor = border.resolvedColor(with: traitCollection).cgColor
        check.image = symbol
        check.tintColor = tint
    }
}

private final class PaddedLabel: UILabel {
    private let insets = UIEdgeInsets(top: 8, left: 14, bottom: 8, right: 14)

    override func drawText(in rect: CGRect) {
        super.drawText(in: rect.inset(by: insets))
    }

    override var intrinsicContentSize: CGSize {
        let size = super.intrinsicContentSize
        return CGSize(width: size.width + insets.left + insets.right, height: size.height + insets.top + insets.bottom)
    }
}
