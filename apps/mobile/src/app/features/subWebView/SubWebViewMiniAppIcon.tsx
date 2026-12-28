import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { SubWebViewMiniApp } from '@chatic/bridge-messages';

interface Props {
    miniApp: SubWebViewMiniApp;
    size: number;
    isDark: boolean;
}

export const SubWebViewMiniAppIcon = ({ miniApp, size, isDark }: Props) => {
    const [failed, setFailed] = useState(false);
    const frame = { width: size, height: size, borderRadius: Math.round(size * 0.28) };
    if (miniApp.icon && !failed) {
        return (
            <Image
                accessibilityIgnoresInvertColors
                source={{ uri: miniApp.icon }}
                style={frame}
                onError={() => setFailed(true)}
            />
        );
    }
    return (
        <View style={[styles.tile, frame, { backgroundColor: isDark ? '#3A3C40' : '#E9EAEC' }]}>
            <Text style={[styles.letter, { fontSize: Math.round(size * 0.5), color: isDark ? '#FFFFFF' : '#53555B' }]}>
                {Array.from(miniApp.name.trim())[0] ?? ''}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    tile: { alignItems: 'center', justifyContent: 'center' },
    letter: { fontWeight: '700' },
});
