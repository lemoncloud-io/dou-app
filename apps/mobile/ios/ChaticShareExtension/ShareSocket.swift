import Foundation

enum ShareSocketError: Error {
    case closed
    case timeout
    case refused(String)
}

actor ShareSocket {
    private typealias Core = ShareSendCore

    private let session: URLSession
    private let task: URLSessionWebSocketTask
    private var pending: [String: CheckedContinuation<Any?, Error>] = [:]
    private var timers: [String: Task<Void, Never>] = [:]
    private var pinger: Task<Void, Never>?
    private var closed = false

    init(url: URL, userAgent: String) {
        var request = URLRequest(url: url)
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        session = URLSession(configuration: .ephemeral)
        task = session.webSocketTask(with: request)
    }

    func open() {
        task.resume()
        Task { await readLoop() }
        pinger = Task { await pingLoop() }
    }

    func close() {
        closed = true
        pinger?.cancel()
        pinger = nil
        task.cancel(with: .normalClosure, reason: nil)
        session.invalidateAndCancel()
        failAll(ShareSocketError.closed)
    }

    func request(_ type: String, _ data: [String: Any], timeout: TimeInterval = Core.requestTimeout) async throws -> Any? {
        guard !closed else { throw ShareSocketError.closed }
        let mid = Core.messageId()
        let text = try Core.envelope(type: type, data: data, mid: mid)
        return try await withCheckedThrowingContinuation { continuation in
            pending[mid] = continuation
            Task {
                do {
                    try await self.task.send(.string(text))
                } catch {
                    self.settle(mid, .failure(ShareSocketError.closed))
                }
            }
            timers[mid] = Task {
                try? await Task.sleep(nanoseconds: UInt64(timeout * 1_000_000_000))
                guard !Task.isCancelled else { return }
                self.settle(mid, .failure(ShareSocketError.timeout))
            }
        }
    }

    private func pingLoop() async {
        while !closed {
            try? await Task.sleep(nanoseconds: UInt64(Core.pingInterval * 1_000_000_000))
            guard !Task.isCancelled, !closed else { return }
            if let text = try? Core.envelope(type: "system.ping", data: [:], mid: Core.messageId()) {
                try? await task.send(.string(text))
            }
        }
    }

    private func readLoop() async {
        while !closed {
            do {
                let message = try await task.receive()
                let text: String
                switch message {
                case let .string(value): text = value
                case let .data(value): text = String(decoding: value, as: UTF8.self)
                @unknown default: continue
                }
                switch Core.reply(text) {
                case let .ok(mid, data): settle(mid, .success(data))
                case let .error(mid, message): settle(mid, .failure(ShareSocketError.refused(message)))
                case .other: continue
                }
            } catch {
                close()
                return
            }
        }
    }

    private func settle(_ mid: String, _ result: Result<Any?, Error>) {
        timers.removeValue(forKey: mid)?.cancel()
        guard let continuation = pending.removeValue(forKey: mid) else { return }
        switch result {
        case let .success(value): continuation.resume(returning: value)
        case let .failure(error): continuation.resume(throwing: error)
        }
    }

    private func failAll(_ error: Error) {
        timers.values.forEach { $0.cancel() }
        timers.removeAll()
        let waiting = pending
        pending.removeAll()
        waiting.values.forEach { $0.resume(throwing: error) }
    }
}
