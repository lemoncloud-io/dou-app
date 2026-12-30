import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { SubWebViewMiniApp } from '@chatic/bridge-messages';

import { t } from '../../utils';
import { SubWebViewMiniAppIcon } from './SubWebViewMiniAppIcon';

interface Props {
    miniApp: SubWebViewMiniApp;
    isDark: boolean;
    onBack: () => void;
    onMore: () => void;
    onClose: () => void;
}

export const SubWebViewRunBar = ({ miniApp, isDark, onBack, onMore, onClose }: Props) => {
    const color = isDark ? '#FFFFFF' : '#222325';
    return (
        <View style={styles.bar}>
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('webview.subBack')}
                hitSlop={8}
                onPress={onBack}
                style={styles.control}
            >
                <Text style={[styles.backGlyph, { color }]}>‹</Text>
            </TouchableOpacity>
            <SubWebViewMiniAppIcon miniApp={miniApp} size={28} isDark={isDark} />
            <Text style={[styles.name, { color }]} numberOfLines={1} ellipsizeMode="tail">
                {miniApp.name}
            </Text>
            {(miniApp.mine || miniApp.detail || miniApp.favorite !== undefined) && (
                <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t('webview.subMore')}
                    hitSlop={8}
                    onPress={onMore}
                    style={styles.control}
                >
                    <Text style={[styles.moreGlyph, { color }]}>⋯</Text>
                </TouchableOpacity>
            )}
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('webview.subClose')}
                hitSlop={8}
                onPress={onClose}
                style={styles.control}
            >
                <Text style={[styles.closeGlyph, { color }]}>✕</Text>
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    bar: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
    control: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    backGlyph: { fontSize: 32, lineHeight: 34 },
    moreGlyph: { fontSize: 22 },
    closeGlyph: { fontSize: 18 },
    name: { flex: 1, marginLeft: 8, fontSize: 16, fontWeight: '600' },
});
