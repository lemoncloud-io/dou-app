import Foundation
import XCTest

final class ShareSendCoreTests: XCTestCase {
    private typealias Core = ShareSendCore
    private typealias Room = ShareIntakeCore.Snapshot.Room

    private let credential = ShareIntakeCore.Credential(
        cid: "c1",
        siteId: "s1",
        uid: "u1",
        wss: "wss://socket.example.com/ws",
        token: "token",
        authId: "auth-1",
        accountId: "acc-1",
        identityId: "idn-1",
        userAgent: "Mozilla/5.0 (iPhone) DoU",
        deviceId: "dev-1"
    )

    private func candidate(_ name: String, size: Int64 = 1_000) -> Core.Candidate {
        Core.Candidate(path: "0/\(name)", name: name, size: size)
    }

    func testSignature_matchesTheWebSigner() {
        XCTAssertEqual(
            Core.signature(current: "2026-12-23T01:02:03.456Z", credential: credential),
            "a2HCq6a/oIf4/nBB5rWDe13sFjnmjHuo4SQNy7qoarE="
        )
    }

    func testSwitchPayload_targetsTheSnapshotPlace_withAnIsoTime() {
        let now = Date(timeIntervalSince1970: 1_797_987_723.456)
        let payload = Core.switchPayload(credential, now: now)
        XCTAssertEqual(payload["target"] as? String, "u1@s1")
        XCTAssertEqual(payload["authId"] as? String, "auth-1")
        XCTAssertEqual(payload["current"] as? String, "2026-12-23T01:02:03.456Z")
        XCTAssertEqual(payload["signature"] as? String, "a2HCq6a/oIf4/nBB5rWDe13sFjnmjHuo4SQNy7qoarE=")
    }

    func testSocketURL_addsV2Once_andOnlyForWebSockets() {
        XCTAssertEqual(Core.socketURL("wss://a.example.com/ws")?.absoluteString, "wss://a.example.com/ws?v2=")
        XCTAssertEqual(Core.socketURL("wss://a.example.com/ws?v2=")?.absoluteString, "wss://a.example.com/ws?v2=")
        XCTAssertEqual(Core.socketURL("wss://a.example.com/ws?x=1")?.absoluteString, "wss://a.example.com/ws?x=1&v2=")
        XCTAssertNil(Core.socketURL("https://a.example.com/ws"))
        XCTAssertNil(Core.socketURL(""))
    }

    func testMessageId_base36TimeAndSixChars() {
        let id = Core.messageId(now: Date(timeIntervalSince1970: 1_797_987_723.456), random: "abc123")
        XCTAssertEqual(id, "m-mxzfgudc-abc123")
        XCTAssertEqual(Core.randomSuffix().count, 6)
    }

    func testEnvelope_andReplies() throws {
        let text = try Core.envelope(type: "chat.send", data: ["channelId": "r1"], mid: "m-1")
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any])
        XCTAssertEqual(object["type"] as? String, "chat.send")
        XCTAssertEqual(object["mid"] as? String, "m-1")
        XCTAssertEqual((object["data"] as? [String: Any])?["channelId"] as? String, "r1")

        guard case let .ok(mid, data) = Core.reply(#"{"type":"auth.update:ok","mid":"m-2","data":{"state":"authenticated"}}"#) else {
            return XCTFail("not ok")
        }
        XCTAssertEqual(mid, "m-2")
        XCTAssertEqual(Core.authState(data), "authenticated")

        guard case let .error(_, message) = Core.reply(#"{"type":"auth.switch:error","mid":"m-3","error":"403 NOT ALLOWED - x"}"#) else {
            return XCTFail("not error")
        }
        XCTAssertTrue(Core.isAuthRefusal(message))
        XCTAssertFalse(Core.isAuthRefusal("500 INTERNAL - boom"))

        for other in [#"{"type":"chat.feed","data":{}}"#, #"{"type":"x:ok"}"#, "not json"] {
            guard case .other = Core.reply(other) else { return XCTFail(other) }
        }
    }

    func testTickets_readTheUploadStartAnswer() {
        let data: [String: Any] = ["list": [
            ["upload": ["id": "up1", "status": "pending"], "transfer": ["method": "PUT", "url": "https://s3.example.com/a", "headers": ["Content-Type": "image/png"], "maxBytes": 100], "thumbnailTransfer": ["method": "PUT", "url": "https://s3.example.com/t"]],
            ["upload": ["id": "up2", "status": "stored"]],
        ]]
        let tickets = Core.tickets(data)
        XCTAssertEqual(tickets?.count, 2)
        XCTAssertEqual(tickets?[0], Core.Ticket(
            id: "up1",
            status: "pending",
            transfer: Core.Transfer(method: "PUT", url: URL(string: "https://s3.example.com/a"), headers: ["Content-Type": "image/png"], maxBytes: 100),
            thumbnail: Core.Transfer(method: "PUT", url: URL(string: "https://s3.example.com/t"), headers: [:], maxBytes: nil)
        ))
        XCTAssertEqual(tickets?[1].status, "stored")
        XCTAssertNil(tickets?[1].transfer.url)
        XCTAssertNil(tickets?[1].thumbnail)
        XCTAssertNil(Core.tickets(["list": [["transfer": [:]]]]))
        XCTAssertNil(Core.tickets(nil))
    }

    func testStoredIds_onlyStored() {
        let data: [String: Any] = ["list": [["id": "a", "status": "stored"], ["id": "b", "status": "failed"]]]
        XCTAssertEqual(Core.storedIds(data), ["a"])
    }

    func testStartAndSendPayloads() {
        let upload = Core.Upload(path: "0/a.png", name: "a.png", type: "image/png", kind: .image, size: 10, width: 4, height: 3)
        let intent = (Core.startPayload([upload])["list"] as? [[String: Any]])?.first
        XCTAssertEqual(intent?["contentType"] as? String, "image/png")
        XCTAssertEqual(intent?["contentSize"] as? Int64, 10)
        XCTAssertEqual(intent?["width"] as? Int, 4)
        XCTAssertNil(intent?["thumbnail"])
        var withThumbnail = upload
        withThumbnail.thumbnail = Core.Thumbnail(path: "0/t.jpg", size: 7, width: 512, height: 384)
        let thumbnail = (Core.startPayload([withThumbnail])["list"] as? [[String: Any]])?.first?["thumbnail"] as? [String: Any]
        XCTAssertEqual(thumbnail?["contentType"] as? String, "image/jpeg")
        XCTAssertEqual(thumbnail?["contentSize"] as? Int64, 7)
        XCTAssertEqual(thumbnail?["width"] as? Int, 512)
        let file = Core.Upload(path: "0/a.pdf", name: "a.pdf", type: "application/pdf", kind: .file, size: 10)
        XCTAssertNil((Core.startPayload([file])["list"] as? [[String: Any]])?.first?["width"])

        XCTAssertNil(Core.sendPayload(channelId: "r1", content: "hi", uploadIds: [])["uploadIds"])
        XCTAssertEqual(Core.sendPayload(channelId: "r1", content: "", uploadIds: ["u"])["uploadIds"] as? [String], ["u"])
    }

    func testFormat_byExtension_asTheWebJudges() {
        XCTAssertEqual(Core.format(name: "IMG.JPG"), Core.Format(type: "image/jpeg", kind: .image))
        XCTAssertEqual(Core.format(name: "clip.mp4"), Core.Format(type: "video/mp4", kind: .video))
        XCTAssertEqual(Core.format(name: "a.hwpx"), Core.Format(type: "application/hwp+zip", kind: .file))
        XCTAssertNil(Core.format(name: "IMG.HEIC"))
        XCTAssertNil(Core.format(name: "clip.mov"))
        XCTAssertNil(Core.format(name: ".png"))
        XCTAssertNil(Core.format(name: "noext"))
        XCTAssertNil(Core.format(name: "page.html"))
        XCTAssertNil(Core.format(name: "page.htm"))
    }

    func testThumbnail_forStillImagesOnly() {
        XCTAssertTrue(Core.wantsThumbnail(Core.Upload(path: "0/a.jpg", name: "a.jpg", type: "image/jpeg", kind: .image, size: 1)))
        XCTAssertFalse(Core.wantsThumbnail(Core.Upload(path: "0/a.gif", name: "a.gif", type: "image/gif", kind: .image, size: 1)))
        XCTAssertFalse(Core.wantsThumbnail(Core.Upload(path: "0/a.pdf", name: "a.pdf", type: "application/pdf", kind: .file, size: 1)))
    }

    func testFailures_onlyAnAuthRefusalCountsAsAuth() {
        XCTAssertEqual(Core.classifyRefusal("403 NOT ALLOWED", at: .authSwitch), .auth)
        XCTAssertEqual(Core.classifyRefusal("401 unauthorized", at: .authUpdate), .auth)
        XCTAssertEqual(Core.classifyRefusal("500 INTERNAL", at: .authSwitch), .offline)
        XCTAssertEqual(Core.classifyRefusal("400 BAD REQUEST - no device linked", at: .device), .offline)
        XCTAssertEqual(Core.classifyRefusal("403 NOT ALLOWED - not a member", at: .room), .upload)
        XCTAssertEqual(Core.classifyRefusal("upload expired", at: .room), .upload)
        XCTAssertNil(Core.classifyAuthState("authenticated"))
        XCTAssertEqual(Core.classifyAuthState("failed"), .auth)
        XCTAssertEqual(Core.classifyAuthState("expired"), .auth)
        XCTAssertEqual(Core.classifyAuthState("validating"), .offline)
        XCTAssertEqual(Core.classifyAuthState(nil), .offline)
    }

    func testPlan_sendsDirectlyOnlyWhatTheWebWouldSendAsIs() {
        XCTAssertEqual(
            Core.plan([candidate("a.png"), candidate("c.pdf")], refused: 0),
            .direct([
                Core.Upload(path: "0/a.png", name: "a.png", type: "image/png", kind: .image, size: 1_000),
                Core.Upload(path: "0/c.pdf", name: "c.pdf", type: "application/pdf", kind: .file, size: 1_000),
            ])
        )
        XCTAssertEqual(Core.plan([], refused: 0), .direct([]))
        XCTAssertEqual(Core.plan([candidate("b.mp4")], refused: 0), .app(.video))
        XCTAssertEqual(Core.plan([candidate("a.png"), candidate("b.MOV")], refused: 0), .app(.video))
        XCTAssertEqual(Core.plan([candidate("b.m4v")], refused: 0), .app(.video))
        XCTAssertEqual(Core.plan([candidate("a.html")], refused: 0), .app(nil))
        XCTAssertEqual(Core.plan([candidate("a.png", size: 20 * 1024 * 1024 + 1)], refused: 0), .app(nil))
        XCTAssertEqual(Core.plan([candidate("a.png", size: 0)], refused: 0), .app(nil))
        XCTAssertEqual(Core.plan([candidate("a.png")], refused: 1), .app(nil))
        XCTAssertEqual(Core.plan([candidate(String(repeating: "가", count: 90) + ".png")], refused: 0), .app(nil))
    }

    func testCaption_isTheMessageTrimmed() {
        XCTAssertEqual(Core.caption(" hi\nhttps://a.example.com "), "hi\nhttps://a.example.com")
        XCTAssertEqual(Core.caption("  "), "")
    }

    func testFilter_byTitle_ignoringCaseAndMarks() {
        let rooms = [Room(id: "1", cid: "c", kind: "dm", title: "Mina Kim"), Room(id: "2", cid: "c", kind: "group", title: "Café")]
        XCTAssertEqual(Core.filter(rooms, query: "").map(\.id), ["1", "2"])
        XCTAssertEqual(Core.filter(rooms, query: "mina").map(\.id), ["1"])
        XCTAssertEqual(Core.filter(rooms, query: "cafe").map(\.id), ["2"])
        XCTAssertEqual(Core.filter(rooms, query: "zzz").map(\.id), [])
    }

    func testToggle_fiveAtMost() {
        XCTAssertEqual(Core.toggle([], id: "a"), .picked(["a"]))
        XCTAssertEqual(Core.toggle(["a", "b"], id: "a"), .picked(["b"]))
        XCTAssertEqual(Core.toggle(["1", "2", "3", "4", "5"], id: "6"), .full)
        XCTAssertEqual(Core.toggle(["1", "2", "3", "4", "5"], id: "5"), .picked(["1", "2", "3", "4"]))
    }

    func testHandoffURL_carriesWhyAndTheRoomsLeft() {
        XCTAssertEqual(
            Core.handoffURL(scheme: "chatic", id: "abc", why: .partial, to: ["r1", "r2"], sent: ["r1"])?.absoluteString,
            "chatic://share?id=abc&why=partial&to=r2&sent=r1"
        )
        XCTAssertEqual(Core.handoffURL(scheme: "chatic", id: "abc", why: nil, to: [], sent: [])?.absoluteString, "chatic://share?id=abc")
        XCTAssertEqual(
            Core.handoffURL(scheme: "chatic", id: "abc", why: .auth, to: ["r1", "r2"], sent: [])?.absoluteString,
            "chatic://share?id=abc&why=auth&to=r1,r2"
        )
    }
}
