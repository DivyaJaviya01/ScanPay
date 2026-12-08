import { Alert, Platform } from 'react-native';

// Cross-platform confirm dialog.
// Alert.alert with multiple buttons does not work on web (react-native-web),
// so fall back to window.confirm there. Same call works on Android/iOS.
export function confirmAction({ title, message, confirmLabel, onConfirm, cancelLabel = 'Cancel' }) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    const ok = window.confirm(`${title}\n\n${message}`);
    if (ok) {
      onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, onPress: onConfirm, style: 'destructive' },
  ]);
}
