import CryptoKit
import Foundation

enum ShareSendCore {
    static let roomMax = 5
    static let requestTimeout: TimeInterval = 20
    static let validatingRetries = 10
    static let pingInterval: TimeInterval = 30
    static let thumbnailMaxEdge = 512
    static let thumbnailQuality = 0.7

    enum Fallback: String {
        case partial
        case auth
        case video
    }

    enum Kind: String {
        case image
        case video
        case file
    }

    struct Format: Equatable {
        let type: String
        let kind: Kind
    }

    static let maxBytes: [Kind: Int64] = [
        .image: 20 * 1024 * 1024,
        .video: 300 * 1024 * 1024,
        .file: 50 * 1024 * 1024,
    ]

    static let maxNameBytes = 255

    private static let formats: [(String, [String], Kind)] = [
        ("image/png", ["png"], .image),
        ("image/jpeg", ["jpg", "jpeg"], .image),
        ("image/gif", ["gif"], .image),
        ("image/webp", ["webp"], .image),
        ("video/mp4", ["mp4"], .video),
        ("application/pdf", ["pdf"], .file),
        ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ["docx"], .file),
        ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ["xlsx"], .file),
        ("application/vnd.openxmlformats-officedocument.presentationml.presentation", ["pptx"], .file),
        ("application/msword", ["doc"], .file),
        ("application/vnd.ms-excel", ["xls"], .file),
        ("application/vnd.ms-powerpoint", ["ppt"], .file),
        ("application/x-hwp", ["hwp"], .file),
        ("application/hwp+zip", ["hwpx"], .file),
        ("text/plain", ["txt"], .file),
        ("text/csv", ["csv"], .file),
        ("text/markdown", ["md"], .file),
        ("application/json", ["json"], .file),
        ("application/zip", ["zip"], .file),
        ("audio/mp4", ["m4a"], .file),
        ("audio/mpeg", ["mp3"], .file),
        ("audio/wav", ["wav"], .file),
        ("audio/ogg", ["ogg"], .file),
    ]

    private static let otherVideos: Set<String> = ["mov", "m4v", "hevc", "3gp", "avi", "mkv", "webm"]

    private static func ext(_ name: String) -> String? {
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return nil }
        return name[name.index(after: dot)...].lowercased()
    }

    static func format(name: String) -> Format? {
        guard let ext = ext(name), let match = formats.first(where: { $0.1.contains(ext) }) else { return nil }
        return Format(type: match.0, kind: match.2)
    }

    static func isVideo(name: String) -> Bool {
        guard let ext = ext(name) else { return false }
        return format(name: name)?.kind == .video || otherVideos.contains(ext)
    }

    static func wantsThumbnail(_ upload: Upload) -> Bool {
        upload.kind == .image && upload.type != "image/gif"
    }

    struct Upload: Equatable {
        let path: String
        let name: String
        let type: String
        let kind: Kind
        let size: Int64
        var width: Int?
        var height: Int?
        var thumbnail: Thumbnail?
    }

    struct Thumbnail: Equatable {
        let path: String
        let size: Int64
        let width: Int
        let height: Int
    }

    struct Candidate: Equatable {
        let path: String
        let name: String
        let size: Int64
    }

    enum Plan: Equatable {
        case direct([Upload])
        case app(Fallback?)
    }

    static func plan(_ candidates: [Candidate], refused: Int) -> Plan {
        if refused > 0 { return .app(nil) }
        var uploads: [Upload] = []
        for candidate in candidates {
            if isVideo(name: candidate.name) { return .app(.video) }
            guard let format = format(name: candidate.name),
                  candidate.name.utf8.count <= maxNameBytes,
                  candidate.size > 0
            else { return .app(nil) }
            guard candidate.size <= maxBytes[format.kind] ?? 0 else { return .app(nil) }
            uploads.append(Upload(path: candidate.path, name: candidate.name, type: format.type, kind: format.kind, size: candidate.size))
        }
        return .direct(uploads)
    }

    static func caption(_ message: String) -> String {
        message.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func filter(_ rooms: [ShareIntakeCore.Snapshot.Room], query: String) -> [ShareIntakeCore.Snapshot.Room] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !needle.isEmpty else { return rooms }
        return rooms.filter { $0.title.range(of: needle, options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive]) != nil }
    }

    enum Toggle: Equatable {
        case picked([String])
        case full
    }

    static func toggle(_ picked: [String], id: String) -> Toggle {
        if picked.contains(id) { return .picked(picked.filter { $0 != id }) }
        guard picked.count < roomMax else { return .full }
        return .picked(picked + [id])
    }

    static func handoffURL(scheme: String, id: String, why: Fallback?, to: [String], sent: [String]) -> URL? {
        var components = URLComponents()
        components.scheme = scheme
        components.host = "share"
        var query = [URLQueryItem(name: "id", value: id)]
        if let why { query.append(URLQueryItem(name: "why", value: why.rawValue)) }
        let remaining = to.filter { !sent.contains($0) }
        if !remaining.isEmpty { query.append(URLQueryItem(name: "to", value: remaining.joined(separator: ","))) }
        if !sent.isEmpty { query.append(URLQueryItem(name: "sent", value: sent.joined(separator: ","))) }
        components.queryItems = query
        return components.url
    }

    static func socketURL(_ wss: String) -> URL? {
        guard var components = URLComponents(string: wss), let scheme = components.scheme?.lowercased(),
              scheme == "wss" || scheme == "ws"
        else { return nil }
        var query = components.queryItems ?? []
        if !query.contains(where: { $0.name == "v2" }) { query.append(URLQueryItem(name: "v2", value: "")) }
        components.queryItems = query
        return components.url
    }

    static func messageId(now: Date = Date(), random: String = randomSuffix()) -> String {
        "m-\(String(Int64(now.timeIntervalSince1970 * 1000), radix: 36))-\(random)"
    }

    static func randomSuffix() -> String {
        let alphabet = Array("abcdefghijklmnopqrstuvwxyz0123456789")
        return String((0..<6).map { _ in alphabet.randomElement()! })
    }

    static func envelope(type: String, data: [String: Any], mid: String) throws -> String {
        let json = try JSONSerialization.data(withJSONObject: ["type": type, "data": data, "mid": mid])
        return String(decoding: json, as: UTF8.self)
    }

    enum Reply {
        case ok(mid: String, data: Any?)
        case error(mid: String, message: String)
        case other
    }

    static func reply(_ text: String) -> Reply {
        guard let object = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
              let type = object["type"] as? String,
              let mid = object["mid"] as? String, !mid.isEmpty
        else { return .other }
        if type.hasSuffix(":ok") { return .ok(mid: mid, data: object["data"]) }
        if type.hasSuffix(":error") {
            return .error(mid: mid, message: (object["error"] as? String) ?? "socket request failed")
        }
        return .other
    }

    static func isoTime(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        formatter.timeZone = TimeZone(identifier: "UTC")
        return formatter.string(from: date)
    }

    static func hmac(_ message: String, key: String) -> String {
        let code = HMAC<SHA256>.authenticationCode(for: Data(message.utf8), using: SymmetricKey(data: Data(key.utf8)))
        return Data(code).base64EncodedString()
    }

    static func signature(current: String, credential: ShareIntakeCore.Credential) -> String {
        let data = [current, credential.accountId, credential.identityId, "", credential.userAgent].joined(separator: "&")
        return hmac(hmac(hmac(data, key: credential.authId), key: credential.accountId), key: credential.identityId)
    }

    static func switchPayload(_ credential: ShareIntakeCore.Credential, now: Date = Date()) -> [String: Any] {
        let current = isoTime(now)
        return [
            "current": current,
            "signature": signature(current: current, credential: credential),
            "authId": credential.authId,
            "target": "\(credential.uid)@\(credential.siteId)",
        ]
    }

    static func authState(_ data: Any?) -> String? {
        (data as? [String: Any])?["state"] as? String
    }

    static func startPayload(_ uploads: [Upload]) -> [String: Any] {
        [
            "list": uploads.map { upload -> [String: Any] in
                var intent: [String: Any] = ["name": upload.name, "contentType": upload.type, "contentSize": upload.size]
                if let width = upload.width, let height = upload.height, width > 0, height > 0 {
                    intent["width"] = width
                    intent["height"] = height
                }
                if let thumbnail = upload.thumbnail {
                    intent["thumbnail"] = [
                        "contentType": "image/jpeg",
                        "contentSize": thumbnail.size,
                        "width": thumbnail.width,
                        "height": thumbnail.height,
                    ]
                }
                return intent
            },
        ]
    }

    struct Transfer: Equatable {
        let method: String
        let url: URL?
        let headers: [String: String]
        let maxBytes: Int64?
    }

    struct Ticket: Equatable {
        let id: String
        let status: String
        let transfer: Transfer
        let thumbnail: Transfer?
    }

    private static func transfer(_ value: Any?) -> Transfer? {
        guard let transfer = value as? [String: Any] else { return nil }
        return Transfer(
            method: (transfer["method"] as? String) ?? "PUT",
            url: (transfer["url"] as? String).flatMap(URL.init(string:)),
            headers: (transfer["headers"] as? [String: Any])?.compactMapValues { "\($0)" } ?? [:],
            maxBytes: (transfer["maxBytes"] as? NSNumber)?.int64Value
        )
    }

    static func tickets(_ data: Any?) -> [Ticket]? {
        guard let list = (data as? [String: Any])?["list"] as? [[String: Any]] else { return nil }
        var result: [Ticket] = []
        for entry in list {
            guard let upload = entry["upload"] as? [String: Any], let id = upload["id"] as? String else { return nil }
            result.append(Ticket(
                id: id,
                status: (upload["status"] as? String) ?? "",
                transfer: transfer(entry["transfer"]) ?? Transfer(method: "PUT", url: nil, headers: [:], maxBytes: nil),
                thumbnail: transfer(entry["thumbnailTransfer"])
            ))
        }
        return result
    }

    static func storedIds(_ data: Any?) -> Set<String> {
        let list = (data as? [String: Any])?["list"] as? [[String: Any]] ?? []
        return Set(list.compactMap { $0["status"] as? String == "stored" ? $0["id"] as? String : nil })
    }

    static func sendPayload(channelId: String, content: String, uploadIds: [String]) -> [String: Any] {
        var payload: [String: Any] = ["channelId": channelId, "content": content]
        if !uploadIds.isEmpty { payload["uploadIds"] = uploadIds }
        return payload
    }

    static func isAuthRefusal(_ message: String) -> Bool {
        let lowered = message.lowercased()
        return ["401", "403", "unauthorized", "not allowed", "expired", "invalid token"].contains { lowered.contains($0) }
    }

    enum Step {
        case device
        case authUpdate
        case authSwitch
        case room
    }

    enum Failure: Equatable {
        case auth
        case offline
        case upload
    }

    static func classifyRefusal(_ message: String, at step: Step) -> Failure {
        switch step {
        case .device: return .offline
        case .authUpdate, .authSwitch: return isAuthRefusal(message) ? .auth : .offline
        case .room: return .upload
        }
    }

    static func classifyAuthState(_ state: String?) -> Failure? {
        switch state {
        case "authenticated": return nil
        case "failed", "expired", "unauthenticated", "invalid": return .auth
        default: return .offline
        }
    }
}
