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
    func composerDidCancel(_ composer: ShareComposerViewController)
    func composer(_ composer: ShareComposerViewController, send rooms: [ShareIntakeCore.Snapshot.Room], message: String)
}

final class ShareComposerViewController: UIViewController {
    private typealias Room = ShareIntakeCore.Snapshot.Room
    private typealias Core = ShareSendCore

    weak var delegate: ShareComposerDelegate?

    private let input: ShareComposerInput
    private var picked: [String] = []
    private var visible: [Room]
    private let avatars = NSCache<NSString, UIImage>()
    private var loadingAvatars: Set<String> = []

    private let cancelButton = UIButton(type: .system)
    private let sendButton = UIButton(type: .system)
    private let titleLabel = UILabel()
    private let placeLabel = UILabel()
    private let messageView = UITextView()
    private let messagePlaceholder = UILabel()
    private let strip = UIStackView()
    private let countLabel = UILabel()
    private let search = UISearchBar()
    private let table = UITableView(frame: .zero, style: .plain)
    private let selection = UISelectionFeedbackGenerator()
    private let notice = UINotificationFeedbackGenerator()

    private let progressPanel = UIStackView()
    private let progressBar = UIProgressView(progressViewStyle: .default)
    private var statusLabels: [String: UILabel] = [:]

    init(input: ShareComposerInput) {
        self.input = input
        visible = input.rooms
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        buildHeader()
        buildMessage()
        buildStrip()
        buildList()
        layout()
        updateCount()
    }

    private func buildHeader() {
        cancelButton.setTitle(text("share.cancel"), for: .normal)
        cancelButton.addTarget(self, action: #selector(cancel), for: .touchUpInside)
        sendButton.setTitle(text("share.send"), for: .normal)
        sendButton.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        sendButton.addTarget(self, action: #selector(send), for: .touchUpInside)
        sendButton.accessibilityIdentifier = "share.send"
        titleLabel.text = "DoU"
        titleLabel.font = .preferredFont(forTextStyle: .headline)
        titleLabel.textAlignment = .center
        placeLabel.text = input.placeName
        placeLabel.font = .preferredFont(forTextStyle: .footnote)
        placeLabel.textColor = .secondaryLabel
        placeLabel.textAlignment = .center
    }

    private func buildMessage() {
        messageView.font = .preferredFont(forTextStyle: .body)
        messageView.text = input.text ?? ""
        messageView.backgroundColor = .secondarySystemBackground
        messageView.layer.cornerRadius = 10
        messageView.textContainerInset = UIEdgeInsets(top: 10, left: 8, bottom: 10, right: 8)
        messageView.delegate = self
        messageView.accessibilityIdentifier = "share.message"
        messagePlaceholder.text = text("share.messagePlaceholder")
        messagePlaceholder.textColor = .placeholderText
        messagePlaceholder.font = messageView.font
        messagePlaceholder.isHidden = !messageView.text.isEmpty
    }

    private func buildStrip() {
        strip.axis = .horizontal
        strip.spacing = 8
        for upload in input.uploads {
            strip.addArrangedSubview(tile(for: upload))
        }
    }

    private func tile(for upload: Core.Upload) -> UIView {
        let box = UIView()
        box.backgroundColor = .secondarySystemBackground
        box.layer.cornerRadius = 8
        box.clipsToBounds = true
        box.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([box.widthAnchor.constraint(equalToConstant: 64), box.heightAnchor.constraint(equalToConstant: 64)])
        if upload.kind == .image, let file = ShareIntakeCore.itemFile(upload.path, in: input.folder) {
            let image = UIImageView()
            image.contentMode = .scaleAspectFill
            image.translatesAutoresizingMaskIntoConstraints = false
            box.addSubview(image)
            NSLayoutConstraint.activate([
                image.topAnchor.constraint(equalTo: box.topAnchor), image.bottomAnchor.constraint(equalTo: box.bottomAnchor),
                image.leadingAnchor.constraint(equalTo: box.leadingAnchor), image.trailingAnchor.constraint(equalTo: box.trailingAnchor),
            ])
            DispatchQueue.global(qos: .userInitiated).async {
                let thumbnail = ShareMedia.image(at: file, side: 128)
                DispatchQueue.main.async { image.image = thumbnail }
            }
        } else {
            let label = UILabel()
            label.text = upload.name
            label.font = .preferredFont(forTextStyle: .caption2)
            label.numberOfLines = 3
            label.textAlignment = .center
            label.lineBreakMode = .byTruncatingMiddle
            label.translatesAutoresizingMaskIntoConstraints = false
            let icon = UIImageView(image: UIImage(systemName: upload.kind == .video ? "film" : "doc"))
            icon.tintColor = .secondaryLabel
            let column = UIStackView(arrangedSubviews: [icon, label])
            column.axis = .vertical
            column.alignment = .center
            column.spacing = 2
            column.translatesAutoresizingMaskIntoConstraints = false
            box.addSubview(column)
            NSLayoutConstraint.activate([
                column.centerYAnchor.constraint(equalTo: box.centerYAnchor),
                column.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 4),
                column.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -4),
            ])
        }
        return box
    }

    private func buildList() {
        countLabel.font = .preferredFont(forTextStyle: .footnote)
        countLabel.textColor = .secondaryLabel
        search.searchBarStyle = .minimal
        search.placeholder = text("share.search")
        search.delegate = self
        search.accessibilityIdentifier = "share.search"
        table.dataSource = self
        table.delegate = self
        table.rowHeight = 56
        table.keyboardDismissMode = .onDrag
        table.register(UITableViewCell.self, forCellReuseIdentifier: "room")
    }

    private func layout() {
        let header = UIStackView(arrangedSubviews: [cancelButton, UIStackView(arrangedSubviews: [titleLabel, placeLabel]), sendButton])
        (header.arrangedSubviews[1] as? UIStackView)?.axis = .vertical
        header.distribution = .equalCentering
        header.alignment = .center

        let stripScroll = UIScrollView()
        stripScroll.showsHorizontalScrollIndicator = false
        stripScroll.isHidden = input.uploads.isEmpty
        strip.translatesAutoresizingMaskIntoConstraints = false
        stripScroll.addSubview(strip)

        let column = UIStackView(arrangedSubviews: [header, messageView, stripScroll, countLabel, search, table])
        column.axis = .vertical
        column.spacing = 10
        column.setCustomSpacing(2, after: countLabel)
        column.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(column)
        messagePlaceholder.translatesAutoresizingMaskIntoConstraints = false
        messageView.addSubview(messagePlaceholder)

        let guide = view.layoutMarginsGuide
        NSLayoutConstraint.activate([
            column.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            column.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            column.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            column.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
            messageView.heightAnchor.constraint(equalToConstant: 88),
            messagePlaceholder.topAnchor.constraint(equalTo: messageView.topAnchor, constant: 10),
            messagePlaceholder.leadingAnchor.constraint(equalTo: messageView.leadingAnchor, constant: 13),
            stripScroll.heightAnchor.constraint(equalToConstant: 64),
            strip.topAnchor.constraint(equalTo: stripScroll.contentLayoutGuide.topAnchor),
            strip.bottomAnchor.constraint(equalTo: stripScroll.contentLayoutGuide.bottomAnchor),
            strip.leadingAnchor.constraint(equalTo: stripScroll.contentLayoutGuide.leadingAnchor),
            strip.trailingAnchor.constraint(equalTo: stripScroll.contentLayoutGuide.trailingAnchor),
            strip.heightAnchor.constraint(equalTo: stripScroll.frameLayoutGuide.heightAnchor),
        ])
    }

    private func updateCount() {
        countLabel.text = String(format: text("share.picked"), picked.count, Core.roomMax)
        sendButton.isEnabled = !picked.isEmpty
    }

    private func text(_ key: String) -> String {
        NSLocalizedString(key, comment: "Share sheet composer")
    }

    @objc private func cancel() {
        delegate?.composerDidCancel(self)
    }

    @objc private func send() {
        let rooms = picked.compactMap { id in input.rooms.first { $0.id == id } }
        let message = messageView.text ?? ""
        guard !rooms.isEmpty else { return }
        guard !input.uploads.isEmpty || !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            notice.notificationOccurred(.warning)
            messageView.becomeFirstResponder()
            return
        }
        view.endEditing(true)
        notice.notificationOccurred(.success)
        showProgress(rooms)
        delegate?.composer(self, send: rooms, message: message)
    }

    private func showProgress(_ rooms: [Room]) {
        view.subviews.forEach { $0.isHidden = true }
        progressPanel.axis = .vertical
        progressPanel.spacing = 14
        progressPanel.translatesAutoresizingMaskIntoConstraints = false
        let heading = UILabel()
        heading.text = text("share.sending")
        heading.font = .preferredFont(forTextStyle: .headline)
        progressPanel.addArrangedSubview(heading)
        progressPanel.addArrangedSubview(progressBar)
        for room in rooms {
            let name = UILabel()
            name.text = room.title
            let status = UILabel()
            status.text = "…"
            status.textColor = .secondaryLabel
            status.accessibilityIdentifier = "share.status.\(room.id)"
            statusLabels[room.id] = status
            let row = UIStackView(arrangedSubviews: [name, status])
            row.distribution = .equalSpacing
            progressPanel.addArrangedSubview(row)
        }
        view.addSubview(progressPanel)
        NSLayoutConstraint.activate([
            progressPanel.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            progressPanel.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            progressPanel.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
        ])
    }

    func setProgress(_ fraction: Float) {
        progressBar.setProgress(fraction, animated: true)
    }

    func setStatus(_ roomId: String, sent: Bool) {
        statusLabels[roomId]?.text = sent ? "✓" : "✕"
        statusLabels[roomId]?.textColor = sent ? .systemGreen : .systemRed
    }

    private func shake(_ cell: UITableViewCell?) {
        let animation = CAKeyframeAnimation(keyPath: "transform.translation.x")
        animation.values = [0, -8, 8, -5, 5, 0]
        animation.duration = 0.3
        cell?.layer.add(animation, forKey: "shake")
    }

    private func loadAvatar(_ room: Room) {
        guard avatars.object(forKey: room.id as NSString) == nil, !loadingAvatars.contains(room.id),
              let raw = room.avatarUrl, let url = URL(string: raw), url.scheme == "https"
        else { return }
        loadingAvatars.insert(room.id)
        let side = Int(36 * UIScreen.main.scale)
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
}

extension ShareComposerViewController: UITableViewDataSource, UITableViewDelegate {
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        visible.count
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let room = visible[indexPath.row]
        let cell = tableView.dequeueReusableCell(withIdentifier: "room", for: indexPath)
        var content = cell.defaultContentConfiguration()
        content.text = room.title
        content.image = avatars.object(forKey: room.id as NSString) ?? UIImage(systemName: room.kind == "group" ? "person.2.circle.fill" : room.kind == "self" ? "note.text" : "person.crop.circle.fill")
        content.imageProperties.maximumSize = CGSize(width: 36, height: 36)
        content.imageProperties.reservedLayoutSize = CGSize(width: 36, height: 36)
        content.imageProperties.cornerRadius = 18
        content.imageProperties.tintColor = .tertiaryLabel
        cell.contentConfiguration = content
        cell.accessoryType = picked.contains(room.id) ? .checkmark : .none
        cell.accessibilityIdentifier = "share.room.\(room.id)"
        loadAvatar(room)
        return cell
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        let room = visible[indexPath.row]
        switch Core.toggle(picked, id: room.id) {
        case let .picked(next):
            picked = next
            selection.selectionChanged()
            tableView.cellForRow(at: indexPath)?.accessoryType = picked.contains(room.id) ? .checkmark : .none
        case .full:
            notice.notificationOccurred(.warning)
            shake(tableView.cellForRow(at: indexPath))
            countLabel.text = String(format: text("share.limit"), Core.roomMax)
            return
        }
        updateCount()
    }
}

extension ShareComposerViewController: UISearchBarDelegate, UITextViewDelegate {
    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
        visible = Core.filter(input.rooms, query: searchText)
        table.reloadData()
    }

    func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {
        searchBar.resignFirstResponder()
    }

    func textViewDidChange(_ textView: UITextView) {
        messagePlaceholder.isHidden = !textView.text.isEmpty
    }
}
