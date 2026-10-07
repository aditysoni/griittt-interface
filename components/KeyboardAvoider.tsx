import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, LayoutChangeEvent, Platform, StyleProp, View, ViewStyle } from 'react-native';

/**
 * Keeps inputs above the keyboard on both platforms.
 *
 * iOS: the standard KeyboardAvoidingView. Android: the app is edge-to-edge (Expo SDK 54
 * default), so the system no longer shrinks the window when the keyboard opens and the
 * keyboard simply covers the bottom of the screen. But some windows (e.g. modals on
 * some phones) are still resized by the system, and padding those as well would leave a
 * gap. So instead of guessing, this measures: whatever part of the keyboard the system
 * didn't already make room for is added as bottom padding — the full keyboard height
 * when nothing resized, nothing when the window shrank.
 *
 * `bottomInset`: space already reserved at the bottom (e.g. a SafeAreaView's bottom
 * edge) that the keyboard covers too, so it isn't counted twice.
 */
export function KeyboardAvoider({ style, children, bottomInset = 0 }: {
  style?: StyleProp<ViewStyle>; children: React.ReactNode; bottomInset?: number;
}) {
  if (Platform.OS === 'ios') {
    return <KeyboardAvoidingView style={style} behavior="padding">{children}</KeyboardAvoidingView>;
  }
  return <AndroidAvoider style={style} bottomInset={bottomInset}>{children}</AndroidAvoider>;
}

function AndroidAvoider({ style, children, bottomInset }: { style?: StyleProp<ViewStyle>; children: React.ReactNode; bottomInset: number }) {
  const [keyboard, setKeyboard] = useState(0); // keyboard height while open
  const closedHeight = useRef(0);               // our height with the keyboard closed
  const [height, setHeight] = useState(0);      // our current height

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (!keyboard) closedHeight.current = h;
    setHeight(h);
  };

  // Padding sits inside this view, so it doesn't change our own measured height: no feedback loop.
  const resizedBy = keyboard ? Math.max(closedHeight.current - height, 0) : 0;
  const padding = keyboard ? Math.max(keyboard - resizedBy - bottomInset, 0) : 0;

  return (
    <View style={[style, { paddingBottom: padding }]} onLayout={onLayout}>
      {children}
    </View>
  );
}
