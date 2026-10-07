import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = Omit<TextInputProps, 'secureTextEntry'> & { iconColor?: string };

/**
 * Password field with a show/hide eye. Also turns off auto-capitalise and
 * autocorrect — the keyboard capitalising the first letter silently broke logins.
 */
export function PasswordInput({ style, iconColor = 'rgba(255,255,255,0.5)', ...props }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={s.wrap}>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        style={[style, s.input]}
        secureTextEntry={!visible}
      />
      <Pressable
        onPress={() => setVisible(v => !v)}
        hitSlop={10}
        style={s.eye}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      >
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={iconColor} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'relative', justifyContent: 'center' },
  // Room on the right so the text never runs under the eye.
  input: { paddingRight: 48 },
  eye: { position: 'absolute', right: 14, height: '100%', justifyContent: 'center' },
});
