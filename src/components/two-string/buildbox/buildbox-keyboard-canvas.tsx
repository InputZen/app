// 2D render of the BuildBox Macropad: the real case shape (keys left, LCD top
// right, dial with its light ring, two red buttons) instead of VIA's generic
// keyboard case. Keys, dial and selection still go through VIA's own 2D
// keycap components, so editing works exactly as before.
import {KeyColorType} from '@the-via/reader';
import React, {useCallback, useMemo} from 'react';
import {shallowEqual} from 'react-redux';
import {getBasicKeyToByte} from 'src/store/definitionsSlice';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedKey} from 'src/store/keymapSlice';
import {getExpressions} from 'src/store/macrosSlice';
import {getHostKeyboardLayout} from 'src/store/settingsSlice';
import {getViaExtraMacroNames} from 'src/store/viaExtraSlice';
import {
  DisplayMode,
  KeyboardCanvasContentProps,
  KeyboardCanvasProps,
  KeysKeys,
} from 'src/types/keyboard-rendering';
import {CSSVarObject, getComboKeyProps} from 'src/utils/keyboard-rendering';
import {keymapExtras} from 'src/utils/keymap-extras';
import {useSkipFontCheck} from 'src/utils/use-skip-font-check';
import {getRGB} from 'src/utils/color-math';
import {Color} from 'three';
import styled from 'styled-components';
import {
  getKeycapSharedProps,
  getKeysKeys,
  getLabels,
} from '../../n-links/key-group';
import {Keycap} from '../unit-key/keycap';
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
const DIAL_COLOR = {c: '#232326', t: '#ffffff'};

const Body = styled.div`
  position: relative;
  box-sizing: border-box;
  background: linear-gradient(160deg, #303033 0%, #262628 45%, #212123 100%);
  /* underglow: the dial ring's purple, reflected on the desk around the case */
  box-shadow: 0 0 14px 2px rgb(168 85 247 / 45%),
    0 0 36px 8px rgb(168 85 247 / 22%), var(--box-shadow-keyboard),
    inset 0 0 0 1px rgb(255 255 255 / 6%), inset 0 0 0 6px #232325,
    inset 0 1px 0 6px rgb(255 255 255 / 4%);
`;

const KeysTray = styled.div`
  position: absolute;
  box-sizing: content-box;
  padding: 3px;
  border-radius: 3px;
  background: #18181a;
  box-shadow: inset 0 1px 3px rgb(0 0 0 / 70%), 0 1px 0 rgb(255 255 255 / 5%);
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
  box-shadow: 0 0 10px 1px rgb(168 85 247 / 55%),
    inset 0 0 6px 1px rgb(168 85 247 / 45%);
  pointer-events: none;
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
  box-shadow: 0 0 0 2px #121213, 0 2px 3px rgb(0 0 0 / 50%);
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
  return (
    <div
      style={{
        transform: `scale(${ratio}, ${ratio})`,
        opacity: shouldHide ? 0 : 1,
        position: 'absolute',
        pointerEvents: shouldHide ? 'none' : 'all',
      }}
    >
      <BuildBoxContent
        {...rest}
        keys={placedKeys}
        width={width}
        height={height}
      />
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
        const name =
          (label.macroName ? label.label : label.tooltipLabel) ||
          label.label ||
          (label.topLabel && `${label.topLabel} ${label.bottomLabel}`) ||
          '';
        return {
          name,
          detail: label.macroName
            ? `${label.tooltipLabel?.split(':')[0]}  ${
                label.macroExpression || ''
              }`
            : label.macroExpression,
        };
      },
      [labels, keys, props.matrixKeycodes],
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
          if (k.d) {
            return null;
          }
          const shared = getKeycapSharedProps(
            k,
            i,
            props,
            keysKeys,
            selectedKeyIndex,
            labels,
            skipFontCheck,
          );
          return (
            <Keycap
              {...getComboKeyProps(k)}
              {...shared}
              color={
                k.ei !== undefined && !keyColors ? DIAL_COLOR : shared.color
              }
            />
          );
        }),
      [
        keys,
        selectedKeyIndex,
        labels,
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
