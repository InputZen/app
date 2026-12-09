// The BuildBox LCD in the 2D render: the selected layer's icon and name, and
// what the selected key does (macro names in full, since keycaps can only fit
// short ones).
import React from 'react';
import {useAppSelector} from 'src/store/hooks';
import {getSelectedKey, getSelectedLayerIndex} from 'src/store/keymapSlice';
import {
  getViaExtraLayerIcons,
  getViaExtraLayerNames,
} from 'src/store/viaExtraSlice';
import {BUILTIN_LAYER_NAMES} from 'src/utils/via-extra';
import {viaExtraIconUrl} from 'src/utils/via-extra-icons';
import styled, {createGlobalStyle} from 'styled-components';
import {BuildBoxGeometry} from './buildbox-layout';

const Bezel = styled.div`
  position: absolute;
  box-sizing: border-box;
  padding: 3px;
  border-radius: 3px;
  background: #121214;
  box-shadow:
    0 0 0 1px #3a3a3e,
    inset 0 1px 2px rgb(0 0 0 / 60%);
`;

const Lcd = styled.div`
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  border-radius: 1px;
  background: radial-gradient(120% 90% at 30% 0%, #17121f 0%, #07070a 70%);
  color: #f4f2fa;
  font-family: 'Fira Sans', Arial, sans-serif;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  user-select: none;
  white-space: normal; /* VIA's canvas container sets nowrap */
`;

// The device's layer font (Nanoplex), rebuilt from the firmware's own glyph
// bitmaps (nanoplex32.qff) so it draws the same pixels as the LCD.
const NanoplexFont = createGlobalStyle`
  @font-face {
    font-family: 'BuildBox Nanoplex';
    src: url('${import.meta.env.BASE_URL}fonts/buildbox-nanoplex.woff2')
      format('woff2');
    font-display: block;
  }
`;

// White box with rounded corners, as on the device (WIDGET_LAYER_BG HSV_WHITE,
// WIDGET_LAYER_CORNER 5 on a 25 px tall box)
const LayerBar = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 4px 4px 0;
  height: 20px;
  padding: 0 5px 0 3px;
  border-radius: 4px;
  background: #ffffff;
  color: #000000;
  font-family: 'BuildBox Nanoplex', 'Fira Code', ui-monospace, monospace;
  font-size: 10px;
  line-height: 1;
  white-space: nowrap;
  -webkit-font-smoothing: none;
`;

const LayerIcon = styled.img`
  width: 16px;
  height: 16px;
  flex: none;
`;

const LayerName = styled.span`
  text-transform: uppercase; /* the device always shows layer names in capitals */
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  text-align: center;
`;

const LayerNumber = styled.span`
  color: #6d28d9;
  flex: none;
`;

const Body = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 4px 8px 8px;
  gap: 4px;
  min-height: 0;
`;

const KeyName = styled.div`
  font-size: 14px;
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

// Macro slot (M0, M1...) on the same line as the macro's custom name
const MacroTag = styled.span`
  margin-left: 6px;
  padding: 0 3px;
  border-radius: 3px;
  background: #7c3aed;
  color: #ffffff;
  font-family: 'Fira Code', ui-monospace, Menlo, monospace;
  font-size: 9px;
  font-weight: 700;
  vertical-align: 2px;
`;

const KeyDetail = styled.div`
  font-family: 'Fira Code', ui-monospace, Menlo, monospace;
  font-size: 8px;
  line-height: 1.3;
  color: #b9b4c8;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const Hint = styled.div`
  font-size: 9px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8f8a9e;
  text-align: center;
`;

export type ScreenKeyInfo = {name: string; tag?: string; detail?: string};

export const BuildBoxScreen: React.FC<{
  keyInfo: (keyIndex: number) => ScreenKeyInfo | null;
  hint: string;
  showSelectedKey: boolean;
}> = ({keyInfo, hint, showSelectedKey}) => {
  const layer = useAppSelector(getSelectedLayerIndex);
  const layerNames = useAppSelector(getViaExtraLayerNames);
  const layerIcons = useAppSelector(getViaExtraLayerIcons);
  const selectedKey = useAppSelector(getSelectedKey);
  const name =
    layerNames[layer]?.trim() || BUILTIN_LAYER_NAMES[layer] || `Layer ${layer}`;
  const iconId = layerIcons[layer];
  const iconUrl = iconId ? viaExtraIconUrl(iconId) : undefined;
  const info =
    !showSelectedKey || selectedKey === null ? null : keyInfo(selectedKey);
  const {screen} = BuildBoxGeometry;

  return (
    <Bezel
      style={{
        left: screen.left,
        top: screen.top,
        width: screen.width,
        height: screen.height,
      }}
    >
      <NanoplexFont />
      <Lcd>
        <LayerBar>
          {iconUrl && <LayerIcon src={iconUrl} alt="" />}
          <LayerName>{name}</LayerName>
          <LayerNumber>L{layer}</LayerNumber>
        </LayerBar>
        <Body>
          {info ? (
            <>
              <KeyName>
                {info.name}
                {info.tag && <MacroTag>{info.tag}</MacroTag>}
              </KeyName>
              {info.detail && <KeyDetail>{info.detail}</KeyDetail>}
            </>
          ) : (
            <Hint>{hint}</Hint>
          )}
        </Body>
      </Lcd>
    </Bezel>
  );
};
