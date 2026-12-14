// 2D render of the BuildBox Macropad: the real case shape (keys left, LCD top
// right, dial with its light ring, two red buttons) instead of VIA's generic
// keyboard case. Keys, dial and selection still go through VIA's own 2D
// keycap components, so editing works exactly as before.
import {evalExpr} from '@the-via/pelpi';
import {KeyColorType} from '@the-via/reader';
import React, {useCallback, useMemo} from 'react';
import {shallowEqual} from 'react-redux';
import {getBasicKeyToByte} from 'src/store/definitionsSlice';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedKey} from 'src/store/keymapSlice';
import {getExpressions} from 'src/store/macrosSlice';
import {getSelectedCustomMenuData} from 'src/store/menusSlice';
import {getHostKeyboardLayout} from 'src/store/settingsSlice';
import {getViaExtraMacroNames} from 'src/store/viaExtraSlice';
import {TestKeyState} from 'src/types/types';
import {
  DisplayMode,
  KeyboardCanvasContentProps,
  KeyboardCanvasProps,
  KeysKeys,
} from 'src/types/keyboard-rendering';
import {getMacroKeycodeIndex, isMacroKeycodeByte} from 'src/utils/key';
import {CSSVarObject, getComboKeyProps} from 'src/utils/keyboard-rendering';
import {keymapExtras} from 'src/utils/keymap-extras';
import {
  isSameMenuLabel,
  MenuTarget,
  openConfigureMenu,
} from 'src/utils/menu-navigation';
import {useSkipFontCheck} from 'src/utils/use-skip-font-check';
import {getRGB} from 'src/utils/color-math';
import {Color} from 'three';
import styled from 'styled-components';
import {
  getKeycapSharedProps,
  getKeysKeys,
  getLabels,
} from '../../n-links/key-group';
import {Keycap, LabelScaleContext} from '../unit-key/keycap';
import {
  BuildBoxGeometry,
  keysBlockHeight,
  keysBlockWidth,
  placeBuildBoxKeys,
} from './buildbox-layout';
import {BuildBoxScreen, ScreenKeyInfo} from './buildbox-screen';

// Smoked keycaps, white legends, dark dial (the light ring is drawn by the case)
const BUILDBOX_PALETTE = {
  [KeyColorType.Alpha]: {c: '#45454b', t: '#ffffff'},
  [KeyColorType.Mod]: {c: '#45454b', t: '#ffffff'},
  [KeyColorType.Accent]: {c: '#45454b', t: '#ffffff'},
};

const Body = styled.div`
  position: relative;
  box-sizing: border-box;
  background: linear-gradient(160deg, #303033 0%, #262628 45%, #212123 100%);
  /* underglow: the dial ring's purple, reflected on the desk around the case */
  box-shadow:
    0 0 14px 2px rgb(168 85 247 / 45%),
    0 0 36px 8px rgb(168 85 247 / 22%),
    var(--box-shadow-keyboard),
    inset 0 0 0 1px rgb(255 255 255 / 6%),
    inset 0 0 0 6px #232325,
    inset 0 1px 0 6px rgb(255 255 255 / 4%);
`;

const KeysTray = styled.div`
  position: absolute;
  box-sizing: content-box;
  padding: 3px;
  border-radius: 3px;
  background: #18181a;
  box-shadow:
    inset 0 1px 3px rgb(0 0 0 / 70%),
    0 1px 0 rgb(255 255 255 / 5%);
`;

const KeysLayer = styled.div`
  position: absolute;
`;

const DialRing = styled.div`
  position: absolute;
  box-sizing: border-box;
  border-radius: 50%;
  background: #141416;
  border-style: solid;
  border-color: #b98cff;
  box-shadow:
    0 0 10px 1px rgb(168 85 247 / 55%),
    inset 0 0 6px 1px rgb(168 85 247 / 45%);
  pointer-events: none;
`;

// Smooth dial with a finger dimple, like the real one (VIA's own encoder is a
// knurled disc). The rim highlight and drop shadow keep its edge readable.
const Knob = styled.div<{$interactive: boolean; $selected: boolean}>`
  position: absolute;
  box-sizing: border-box;
  border-radius: 50%;
  background: radial-gradient(
    circle at 38% 30%,
    #333336 0%,
    #222225 45%,
    #18181a 80%,
    #121214 100%
  );
  box-shadow:
    0 0 0 1.5px #0b0b0c,
    0 3px 6px rgb(0 0 0 / 65%),
    inset 0 1px 0 rgb(255 255 255 / 14%),
    inset 0 0 0 2px rgb(255 255 255 / 4%),
    inset 0 -3px 5px rgb(0 0 0 / 45%)
      ${(p) => (p.$selected ? ', 0 0 0 3px #ffffff' : '')};
  cursor: ${(p) => (p.$interactive ? 'pointer' : 'default')};
  transition:
    transform 0.15s ease-out,
    filter 0.15s ease-out;
  ${(p) =>
    p.$selected ? 'animation: .75s infinite alternate select-glow;' : ''}
  &:hover > div {
    transform: rotate(${(p) => (p.$interactive ? 100 : 0)}deg);
  }
`;

const KnobRotor = styled.div`
  position: absolute;
  inset: 0;
  transition: transform 0.5s ease-out;
`;

const Dimple = styled.div`
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(circle at 55% 65%, #2c2c2f 0%, #131315 75%);
  box-shadow:
    inset 0 1px 2px rgb(0 0 0 / 80%),
    0 1px 0 rgb(255 255 255 / 7%);
`;

const RedButton = styled.div`
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(
    circle at 40% 35%,
    #ff6b6b 0%,
    #f23f46 55%,
    #c9252c 100%
  );
  box-shadow:
    0 0 0 2px #121213,
    0 2px 3px rgb(0 0 0 / 50%);
`;

// VIA's selected-key pulse is a brightness change, which hardly shows on dark
// keycaps, so the BuildBox render also outlines the selected key.
const SelectedOutline = styled.div`
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #a855f7;
  border-radius: 5px;
  box-shadow: 0 0 8px 1px rgb(168 85 247 / 70%);
  pointer-events: none;
  z-index: 2;
`;

// The definition's menu page for the dial: an item labelled "Knob" inside a
// keyboard menu (BUILDBOX CONFIGS > Knob in the BuildBox definition).
// Skips a menu or item hidden by its showIf, as the menu pane does, and finds
// nothing until the menu values are loaded, so the dial falls back to the
// encoder keymap instead of opening a page that cannot be shown.
const findKnobMenu = (
  definition: any,
  menuData: Record<string, any> | undefined,
): MenuTarget | undefined => {
  if (!menuData) {
    return undefined;
  }
  const isShown = (elem: any) =>
    !('showIf' in elem) || !!evalExpr(elem.showIf as string, menuData);
  for (const menu of definition?.menus ?? []) {
    if (typeof menu !== 'object' || !isShown(menu)) {
      continue;
    }
    const item = (menu.content ?? []).find(
      (c: any) =>
        typeof c?.label === 'string' &&
        isSameMenuLabel(c.label, 'Knob') &&
        isShown(c),
    );
    if (item) {
      return {menu: menu.label, item: item.label};
    }
  }
  return undefined;
};

const getRGBPalette = (keyColors: number[][]) =>
  keyColors.map(([hue, sat]) => {
    const rgbStr = getRGB({
      hue: Math.round((255 * hue) / 360),
      sat: Math.round(255 * sat),
    });
    const srgbStr = `#${new Color(rgbStr).getHexString()}`;
    return {c: srgbStr, t: srgbStr};
  });

const getPosition = (x: number, y: number): [number, number, number] => [
  x - CSSVarObject.keyWidth / 2,
  y - CSSVarObject.keyHeight / 2,
  0,
];

export const BuildBoxKeyboardCanvas: React.FC<
  KeyboardCanvasProps<React.MouseEvent> & {
    fallback: React.FC<KeyboardCanvasProps<React.MouseEvent>>;
  }
> = (props) => {
  const {containerDimensions, shouldHide, fallback: Fallback, ...rest} = props;
  const placedKeys = useMemo(() => placeBuildBoxKeys(rest.keys), [rest.keys]);
  if (!placedKeys) {
    const {fallback, ...fallbackProps} = props;
    return <Fallback {...fallbackProps} />;
  }
  const {width, height} = BuildBoxGeometry;
  const minPadding = 35;
  // Like VIA's own render: shrink to fit, but never blow up past 1:1 by much
  const ratio =
    Math.min(
      1.25,
      containerDimensions.width / (width + minPadding * 2),
      containerDimensions.height / (height + minPadding * 2),
    ) || 1;
  // Keycap labels are bitmaps: when enlarged, draw them at the enlarged size.
  // Rounded up to 1/8 steps so resizing the window doesn't repaint every key
  // on each pixel; shrinking needs nothing (the screen density is enough).
  const labelScale = ratio > 1 ? Math.ceil(ratio * 8) / 8 : 1;
  return (
    <div
      style={{
        transform: `scale(${ratio}, ${ratio})`,
        opacity: shouldHide ? 0 : 1,
        position: 'absolute',
        pointerEvents: shouldHide ? 'none' : 'all',
      }}
    >
      <LabelScaleContext.Provider value={labelScale}>
        <BuildBoxContent
          {...rest}
          keys={placedKeys}
          width={width}
          height={height}
        />
      </LabelScaleContext.Provider>
    </div>
  );
};

const BuildBoxContent: React.FC<KeyboardCanvasContentProps<React.MouseEvent>> =
  React.memo((props) => {
    const dispatch = useAppDispatch();
    const selectedKey = useAppSelector(getSelectedKey);
    const macroExpressions = useAppSelector(getExpressions);
    const macros = useAppSelector((state) => state.macros);
    const macroNames = useAppSelector(getViaExtraMacroNames);
    const customMenuData = useAppSelector(getSelectedCustomMenuData);
    const skipFontCheck = useSkipFontCheck();
    const {basicKeyToByte, byteToKey} = useAppSelector(getBasicKeyToByte);
    const hostKeyboardLayout = useAppSelector(getHostKeyboardLayout);
    const keycodeLUT = keymapExtras[hostKeyboardLayout]?.keycodeLUT;
    const {keys, definition, keyColors, selectable, mode} = props;
    const selectedKeyIndex =
      props.selectedKey === undefined ? selectedKey : props.selectedKey;

    const palette = useMemo(
      () => (keyColors ? getRGBPalette(keyColors) : BUILDBOX_PALETTE),
      [keyColors],
    );
    const keysKeys: KeysKeys<React.MouseEvent> = useMemo(
      () => getKeysKeys(props, palette, dispatch, getPosition),
      [keys, palette, props.onKeycapPointerDown, props.onKeycapPointerOver],
    );
    // Every key uses the BuildBox label rules (see paintFittedLabel in
    // keycap.tsx): one size that fits 5 characters a line, centred, shrunk
    // only when needed. Two-legend keys ("!" over "1") keep their two lines.
    const labels = useMemo(
      () =>
        getLabels(
          props,
          macroExpressions,
          basicKeyToByte,
          byteToKey,
          keycodeLUT,
          macroNames,
        ),
      [keys, props.matrixKeycodes, macros, definition, keycodeLUT, macroNames],
    );
    const fittedLabels = useMemo(
      () =>
        labels.map((label: any) =>
          !label || label.macroName
            ? label
            : {
                ...label,
                key: `fit:${label.key}`, // keycaps redraw when the key changes
                fitText: label.topLabel
                  ? `${label.topLabel}\n${label.bottomLabel}`
                  : label.label,
              },
        ),
      [labels],
    );

    const keyInfo = useCallback(
      (i: number): ScreenKeyInfo | null => {
        const label = labels[i];
        const key = keys[i];
        if (!key || key.d) {
          return null;
        }
        if (key.ei !== undefined) {
          return {name: 'Dial', detail: 'Press, turn left, turn right'};
        }
        if (!label || !props.matrixKeycodes[i]) {
          return {name: 'Empty', detail: 'Nothing assigned (KC_NO)'};
        }
        const keycode = props.matrixKeycodes[i];
        if (isMacroKeycodeByte(keycode, basicKeyToByte)) {
          // Macros: the custom name, or "Macro 2" when unnamed, then the
          // slot ("M2") highlighted next to it and the contents below
          const slot = getMacroKeycodeIndex(keycode, basicKeyToByte);
          return {
            name: (label.macroName && label.label) || `Macro ${slot}`,
            tag: `M${slot}`,
            detail: label.macroExpression || '(Empty)',
          };
        }
        const name =
          label.tooltipLabel ||
          label.label ||
          (label.topLabel && `${label.topLabel} ${label.bottomLabel}`) ||
          '';
        return {name};
      },
      [labels, keys, props.matrixKeycodes, basicKeyToByte],
    );

    const selectedOutline = useMemo(() => {
      const k = selectedKeyIndex === null ? undefined : keys[selectedKeyIndex];
      if (
        !k ||
        k.d ||
        k.ei !== undefined ||
        mode !== DisplayMode.Configure ||
        !selectable
      ) {
        return null;
      }
      const [x, y] = keysKeys.coords[selectedKeyIndex!].position;
      const width = k.w * CSSVarObject.keyXPos - CSSVarObject.keyXSpacing;
      const height = k.h * CSSVarObject.keyYPos - CSSVarObject.keyYSpacing;
      const pad = 2;
      return {
        left: CSSVarObject.keyWidth / 2 + x - width / 2 - pad,
        top: CSSVarObject.keyHeight / 2 + y - height / 2 - pad,
        width: width + pad * 2,
        height: height + pad * 2,
      };
    }, [selectedKeyIndex, keys, keysKeys, mode, selectable]);

    const elems = useMemo(
      () =>
        keys.map((k, i) => {
          if (k.d || k.ei !== undefined) {
            return null; // the dial is drawn by <Knob> below
          }
          const shared = getKeycapSharedProps(
            k,
            i,
            props,
            keysKeys,
            selectedKeyIndex,
            fittedLabels,
            skipFontCheck,
          );
          return <Keycap {...getComboKeyProps(k)} {...shared} />;
        }),
      [
        keys,
        selectedKeyIndex,
        fittedLabels,
        props.pressedKeys,
        selectable,
        palette,
        definition.vendorProductId,
        skipFontCheck,
      ],
    );

    const {
      keys: keysOrigin,
      dial,
      buttons,
      radius,
      width,
      height,
    } = BuildBoxGeometry;
    const ringSize = dial.ringRadius * 2;
    const knobSize = dial.knobUnits * CSSVarObject.keyWidth;
    const dimpleSize = Math.round(knobSize * 0.17);
    const encoderIndex = keys.findIndex((k) => !k.d && k.ei !== undefined);
    const knobMenu = findKnobMenu(definition, customMenuData || undefined);
    const knobInteractive =
      encoderIndex >= 0 && !!selectable && mode === DisplayMode.Configure;
    const knobPressed =
      mode === DisplayMode.Test &&
      encoderIndex >= 0 &&
      props.pressedKeys?.[encoderIndex] === TestKeyState.KeyDown;
    const buttonTitles = (definition.customKeycodes || [])
      .slice(0, 2)
      .map((k) => k?.title || k?.name);

    return (
      <Body style={{width, height, borderRadius: radius}}>
        <KeysTray
          style={{
            left: keysOrigin.left - 3,
            top: keysOrigin.top - 3,
            width: keysBlockWidth,
            height: keysBlockHeight,
          }}
        />
        {mode !== DisplayMode.ConfigureColors && (
          <BuildBoxScreen
            keyInfo={keyInfo}
            showSelectedKey={mode === DisplayMode.Configure}
            hint={
              mode === DisplayMode.Test
                ? 'Press a key to test'
                : mode === DisplayMode.Configure && selectable
                  ? 'Pick a key to edit'
                  : 'BuildBox'
            }
          />
        )}
        <DialRing
          style={{
            left: dial.centerX - dial.ringRadius,
            top: dial.centerY - dial.ringRadius,
            width: ringSize,
            height: ringSize,
            borderWidth: dial.ringWidth,
          }}
        />
        <Knob
          $interactive={knobInteractive}
          $selected={knobInteractive && selectedKeyIndex === encoderIndex}
          title={knobInteractive ? 'Dial settings' : undefined}
          onClick={(evt) => {
            if (!knobInteractive) {
              return;
            }
            evt.stopPropagation();
            // Dial settings live in the definition's BUILDBOX CONFIGS > Knob
            // page; without it, fall back to VIA's encoder keymap pane.
            if (!(knobMenu && openConfigureMenu(knobMenu))) {
              keysKeys.coords[encoderIndex].onClick(evt, encoderIndex);
            }
          }}
          style={{
            left: dial.centerX - knobSize / 2,
            top: dial.centerY - knobSize / 2,
            width: knobSize,
            height: knobSize,
            transform: knobPressed ? 'scale(0.96)' : undefined,
            filter: knobPressed ? 'brightness(0.8)' : undefined,
          }}
        >
          <KnobRotor>
            <Dimple
              style={{
                width: dimpleSize,
                height: dimpleSize,
                left: knobSize * 0.87 - dimpleSize / 2,
                top: knobSize / 2 - dimpleSize / 2,
              }}
            />
          </KnobRotor>
        </Knob>
        {[buttons.leftX, buttons.rightX].map((x, i) => (
          <RedButton
            key={i}
            title={buttonTitles[i]}
            style={{
              left: x - buttons.radius,
              top: buttons.centerY - buttons.radius,
              width: buttons.radius * 2,
              height: buttons.radius * 2,
            }}
          />
        ))}
        <KeysLayer
          style={{
            left: keysOrigin.left,
            top: keysOrigin.top,
            pointerEvents: selectable ? 'all' : 'none',
          }}
        >
          {elems}
          {selectedOutline && <SelectedOutline style={selectedOutline} />}
        </KeysLayer>
      </Body>
    );
  }, shallowEqual);
