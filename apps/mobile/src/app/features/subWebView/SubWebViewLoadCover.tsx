import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { t } from '../../utils';

interface Props {
    state: 'loading' | 'failed';
    miniApp: boolean;
    isDark: boolean;
    backgroundColor: string;
    onRetry: () => void;
}

export const SubWebViewLoadCover = ({ state, miniApp, isDark, backgroundColor, onRetry }: Props) => {
    const color = isDark ? '#FFFFFF' : '#222325';
    const muted = isDark ? '#A9ABB1' : '#84888F';
    const failed = state === 'failed';
    const title = failed
        ? t(miniApp ? 'webview.subFailedMiniApp' : 'webview.subFailedPage')
        : t(miniApp ? 'webview.subLoadingMiniApp' : 'webview.subLoadingPage');
    return (
        <View
            style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor }]}
            accessibilityRole={failed ? 'alert' : 'progressbar'}
        >
            {!failed && <ActivityIndicator color={muted} />}
            <Text style={[styles.title, { color }]}>{title}</Text>
            <Text style={[styles.message, { color: muted }]}>
                {t(failed ? 'webview.subFailedMessage' : 'webview.subLoadingMessage')}
            </Text>
            {failed && (
                <TouchableOpacity
                    accessibilityRole="button"
                    onPress={onRetry}
                    style={[styles.retry, { backgroundColor: color }]}
                >
                    <Text style={[styles.retryText, { color: backgroundColor }]}>{t('webview.retry')}</Text>
                </TouchableOpacity>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    cover: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    title: { marginTop: 16, fontSize: 17, fontWeight: '700', textAlign: 'center' },
    message: { marginTop: 6, fontSize: 14, textAlign: 'center' },
    retry: {
        marginTop: 20,
        minWidth: 120,
        height: 44,
        paddingHorizontal: 20,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    retryText: { fontSize: 15, fontWeight: '600' },
});
