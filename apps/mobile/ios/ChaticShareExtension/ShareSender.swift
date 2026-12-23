import Foundation
import os

enum ShareSendError: Error {
    case auth
    case offline
    case upload
}

final class ShareSender {
    private typealias Core = ShareSendCore

    private static let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "ChaticShareExtension", category: "share-send")

    private let credential: ShareIntakeCore.Credential
    private let folder: URL
    private var socket: ShareSocket?

    init(credential: ShareIntakeCore.Credential, folder: URL) {
        self.credential = credential
        self.folder = folder
    }

    func connect() async throws {
        guard let url = Core.socketURL(credential.wss) else { throw ShareSendError.offline }
        let socket = ShareSocket(url: url, userAgent: credential.userAgent)
        self.socket = socket
        await socket.open()
        try await step(.device) { _ = try await socket.request("device.save", ["id": self.credential.deviceId, "platform": "ios"]) }
        try await authenticate(socket)
        try await step(.authSwitch) { _ = try await socket.request("auth.switch", Core.switchPayload(self.credential)) }
        Self.log.info("connected")
    }

    private func step(_ step: Core.Step, _ work: () async throws -> Void) async throws {
        do {
            try await work()
        } catch let error as ShareSendError {
            throw error
        } catch let ShareSocketError.refused(message) {
            let failure = Core.classifyRefusal(message, at: step)
            Self.log.error("a share step was refused: \(String(describing: step), privacy: .public) → \(String(describing: failure), privacy: .public)")
            throw Self.error(failure)
        } catch {
            Self.log.error("a share step failed: \(String(describing: step), privacy: .public) \(Self.describe(error), privacy: .public)")
            throw ShareSendError.offline
        }
    }

    private static func error(_ failure: Core.Failure) -> ShareSendError {
        switch failure {
        case .auth: return .auth
        case .offline: return .offline
        case .upload: return .upload
        }
    }

    private static func describe(_ error: Error) -> String {
        if let urlError = error as? URLError { return "URLError \(urlError.code.rawValue)" }
        if let socketError = error as? ShareSocketError {
            switch socketError {
            case .closed: return "closed"
            case .timeout: return "timeout"
            case .refused: return "refused"
            }
        }
        return String(describing: type(of: error))
    }

    private func authenticate(_ socket: ShareSocket) async throws {
        for attempt in 0...Core.validatingRetries {
            var state: String?
            try await step(.authUpdate) {
                state = Core.authState(try await socket.request("auth.update", ["token": self.credential.token]))
            }
            switch Core.classifyAuthState(state) {
            case nil: return
            case .auth?:
                Self.log.error("the share credential was refused: \(state ?? "none", privacy: .public)")
                throw ShareSendError.auth
            default:
                guard state == "validating", attempt < Core.validatingRetries else {
                    Self.log.error("the share credential was not settled: \(state ?? "none", privacy: .public)")
                    throw ShareSendError.offline
                }
                try await Task.sleep(nanoseconds: 1_500_000_000)
            }
        }
        throw ShareSendError.offline
    }

    func close() async {
        await socket?.close()
        socket = nil
    }

    func send(to channelId: String, uploads: [ShareSendCore.Upload], content: String, progress: @escaping (Int64) -> Void) async throws {
        guard let socket else { throw ShareSendError.offline }
        try await step(.room) {
            var uploadIds: [String] = []
            if !uploads.isEmpty {
                guard let tickets = Core.tickets(try await socket.request("upload.start", Core.startPayload(uploads))),
                      tickets.count == uploads.count
                else { throw ShareSendError.upload }
                for (upload, ticket) in zip(uploads, tickets) {
                    guard ticket.status != "failed" else { throw ShareSendError.upload }
                    if ticket.status != "stored" {
                        try await self.put(file: upload.path, size: upload.size, type: upload.type, ticket.transfer, progress: progress)
                        if let thumbnail = upload.thumbnail, let transfer = ticket.thumbnail {
                            try? await self.put(file: thumbnail.path, size: thumbnail.size, type: "image/jpeg", transfer, progress: { _ in })
                        }
                    } else {
                        progress(upload.size)
                    }
                    uploadIds.append(ticket.id)
                }
                let stored = Core.storedIds(try await socket.request("upload.complete", ["list": uploadIds.map { ["id": $0] }]))
                guard uploadIds.allSatisfy(stored.contains) else { throw ShareSendError.upload }
            }
            _ = try await socket.request("chat.send", Core.sendPayload(channelId: channelId, content: content, uploadIds: uploadIds))
        }
    }

    private func put(file path: String, size: Int64, type: String, _ transfer: Core.Transfer, progress: @escaping (Int64) -> Void) async throws {
        guard let url = transfer.url, let file = ShareIntakeCore.itemFile(path, in: folder) else { throw ShareSendError.upload }
        if let max = transfer.maxBytes, max > 0, size > max { throw ShareSendError.upload }
        var request = URLRequest(url: url)
        request.httpMethod = transfer.method
        transfer.headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
        if request.value(forHTTPHeaderField: "Content-Type") == nil {
            request.setValue(type, forHTTPHeaderField: "Content-Type")
        }
        let delegate = UploadProgress(progress)
        let (_, response) = try await URLSession.shared.upload(for: request, fromFile: file, delegate: delegate)
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw ShareSendError.upload
        }
        delegate.finish(size)
    }
}

private final class UploadProgress: NSObject, URLSessionTaskDelegate {
    private let report: (Int64) -> Void
    private var reported: Int64 = 0
    private let lock = NSLock()

    init(_ report: @escaping (Int64) -> Void) {
        self.report = report
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64, totalBytesExpectedToSend: Int64) {
        add(totalBytesSent)
    }

    func finish(_ total: Int64) {
        add(total)
    }

    private func add(_ total: Int64) {
        lock.lock()
        let delta = total - reported
        if delta > 0 { reported = total }
        lock.unlock()
        if delta > 0 { report(delta) }
    }
}
