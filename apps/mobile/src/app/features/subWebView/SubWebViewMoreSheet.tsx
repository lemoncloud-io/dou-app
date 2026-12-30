import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { SubWebViewMiniApp } from '@chatic/bridge-messages';

import { useSubWebViewBack } from '../../subWebView/useSubWebViewBack';
import { t } from '../../utils';
import { SubWebViewMiniAppIcon } from './SubWebViewMiniAppIcon';

interface Props {
    miniApp: SubWebViewMiniApp;
    isDark: boolean;
    bottomInset: number;
    favorite: boolean | undefined;
    onDismiss: () => void;
    onDetail: () => void;
    onFavorite: (favorite: boolean) => void;
    onEdit: () => void;
    onDelete: () => void;
}

export const SUB_WEBVIEW_SHEET_ENTER_MS = 220;

export const SubWebViewMoreSheet = ({
    miniApp,
    isDark,
    bottomInset,
    favorite,
    onDismiss,
    onDetail,
    onFavorite,
    onEdit,
    onDelete,
}: Props) => {
    const entered = useRef(new Animated.Value(0)).current;
    const enter = () =>
        Animated.timing(entered, {
            toValue: 1,
            duration: SUB_WEBVIEW_SHEET_ENTER_MS,
            useNativeDriver: true,
        }).start();
    useSubWebViewBack(onDismiss);

    const color = isDark ? '#FFFFFF' : '#222325';
    const surface = isDark ? '#232427' : '#FFFFFF';
    const soft = isDark ? '#34363A' : '#F1F2F5';
    return (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onLayout={enter}>
            <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: entered }]}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('webview.subClose')}
                    style={StyleSheet.absoluteFill}
                    onPress={onDismiss}
                />
            </Animated.View>
            <Animated.View
                style={[
                    styles.sheet,
                    {
                        backgroundColor: surface,
                        paddingBottom: bottomInset + 12,
                        transform: [{ translateY: entered.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }],
                    },
                ]}
            >
                <View style={styles.head}>
                    <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={t('webview.subClose')}
                        hitSlop={8}
                        onPress={onDismiss}
                        style={styles.dismiss}
                    >
                        <Text style={[styles.dismissGlyph, { color }]}>✕</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.identity}>
                    <SubWebViewMiniAppIcon miniApp={miniApp} size={56} isDark={isDark} />
                    <View style={styles.nameRow}>
                        <Text style={[styles.name, { color }]} numberOfLines={1}>
                            {miniApp.name}
                        </Text>
                        {miniApp.mine && (
                            <View style={[styles.badge, { backgroundColor: color }]}>
                                <Text style={[styles.badgeText, { color: surface }]}>{t('webview.subMine')}</Text>
                            </View>
                        )}
                    </View>
                </View>
                {miniApp.detail && (
                    <TouchableOpacity
                        accessibilityRole="button"
                        onPress={onDetail}
                        style={[styles.detail, { backgroundColor: soft }]}
                    >
                        <Text style={[styles.itemText, { color }]}>{t('webview.subDetail')}</Text>
                    </TouchableOpacity>
                )}
                {favorite !== undefined && (
                    <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => onFavorite(!favorite)}
                        style={styles.item}
                    >
                        <Text style={[styles.itemText, { color }]}>
                            {t(favorite ? 'webview.subFavoriteRemove' : 'webview.subFavoriteAdd')}
                        </Text>
                    </TouchableOpacity>
                )}
                {miniApp.mine && (
                    <>
                        <TouchableOpacity accessibilityRole="button" onPress={onEdit} style={styles.item}>
                            <Text style={[styles.itemText, { color }]}>{t('webview.subEdit')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity accessibilityRole="button" onPress={onDelete} style={styles.item}>
                            <Text style={[styles.itemText, styles.destructive]}>{t('webview.subDelete')}</Text>
                        </TouchableOpacity>
                    </>
                )}
            </Animated.View>
        </View>
    );
};

const styles = StyleSheet.create({
    scrim: { backgroundColor: 'rgba(0, 0, 0, 0.45)' },
    sheet: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 16,
    },
    head: { height: 48, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
    dismiss: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    dismissGlyph: { fontSize: 18 },
    identity: { alignItems: 'center', paddingBottom: 16 },
    nameRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, maxWidth: '100%' },
    name: { flexShrink: 1, fontSize: 18, fontWeight: '700' },
    badge: { marginLeft: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    badgeText: { fontSize: 11, fontWeight: '700' },
    detail: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    item: { minHeight: 52, justifyContent: 'center' },
    itemText: { fontSize: 16 },
    destructive: { color: '#E5484D' },
});
