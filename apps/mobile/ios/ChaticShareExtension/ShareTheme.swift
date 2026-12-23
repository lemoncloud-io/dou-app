import UIKit

enum ShareTheme {
    static let background = color(light: 0xFFFFFF, dark: 0x1C1C1C)
    static let foreground = color(light: 0x14181F, dark: 0xFAFAFA)
    static let muted = color(light: 0xF1F2F4, dark: 0x333333)
    static let description = color(light: 0x6E7687, dark: 0xA8A8A8)
    static let placeholder = color(light: 0xBABCBF, dark: 0x7A7A7A)
    static let border = color(light: 0xE5E7EB, dark: 0x404040)
    static let brand = color(light: 0x10254A, dark: 0x335E99)
    static let brandForeground = UIColor.white
    static let primary = color(light: 0xB0EA10, dark: 0xB0EA10)
    static let primaryForeground = color(light: 0x14181F, dark: 0x14181F)
    static let mainAccent = color(light: 0x8EC007, dark: 0xB0EA10)
    static let destructive = color(light: 0xEF4444, dark: 0xE35D5D)
    static let toast = color(light: 0x3A3C40, dark: 0x3A3C40)
    static let toastForeground = color(light: 0xF4F5F6, dark: 0xF4F5F6)

    static let sheetRadius: CGFloat = 24
    static let fieldRadius: CGFloat = 16

    static func font(_ size: CGFloat, _ weight: UIFont.Weight = .regular) -> UIFont {
        UIFontMetrics.default.scaledFont(for: .systemFont(ofSize: size, weight: weight))
    }

    private static func color(light: UInt32, dark: UInt32) -> UIColor {
        UIColor { traits in rgb(traits.userInterfaceStyle == .dark ? dark : light) }
    }

    private static func rgb(_ value: UInt32) -> UIColor {
        UIColor(
            red: CGFloat((value >> 16) & 0xFF) / 255,
            green: CGFloat((value >> 8) & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }
}
