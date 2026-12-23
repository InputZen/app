import {FC, useEffect, useState} from 'react';
import styled from 'styled-components';
import {Cell} from '../grid';
import {title, component} from '../../icons/adjust';
import {MacroEditor} from './submenus/macros/macro-editor';
import {macroColors, MacroList} from './submenus/macros/macro-list';
import {MacroUsage} from './submenus/macros/macro-usage';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {getSelectedConnectedDevice} from '../../../store/devicesSlice';
import {
  getAST,
  getIsDelaySupported,
  saveMacroSequence,
} from '../../../store/macrosSlice';
import {getViaExtraMacroNames} from '../../../store/viaExtraSlice';
import {RawKeycodeSequence} from '../../../utils/macro-api/types';

const EditorCell = styled(Cell)`
  border-top: 1px solid var(--border_color_cell);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  ${macroColors}
`;

const NO_STEPS: RawKeycodeSequence = [];

export const Pane: FC = () => {
  const dispatch = useAppDispatch();
  const selectedDevice = useAppSelector(getSelectedConnectedDevice);
  const ast = useAppSelector(getAST);
  const macroNames = useAppSelector(getViaExtraMacroNames);
  const isDelaySupported = useAppSelector(getIsDelaySupported);

  const [selectedMacro, setSelectedMacro] = useState(0);
  // Unsaved changes per macro, so looking at another macro doesn't lose them
  const [drafts, setDrafts] = useState<Record<number, RawKeycodeSequence>>({});

  const devicePath = selectedDevice?.path;
  useEffect(() => {
    setDrafts({});
    setSelectedMacro(0);
  }, [devicePath]);

  if (!selectedDevice) {
    return null;
  }

  const setDraft = (macro: number, draft?: RawKeycodeSequence) =>
    setDrafts(({[macro]: _, ...others}) =>
      draft ? {...others, [macro]: draft} : others,
    );

  return (
    <>
      <MacroList
        selectedMacro={selectedMacro}
        onSelect={setSelectedMacro}
        unsaved={Object.keys(drafts).map(Number)}
      />
      <EditorCell>
        <MacroEditor
          key={selectedMacro}
          macroIndex={selectedMacro}
          name={macroNames[selectedMacro]}
          saved={ast[selectedMacro] ?? NO_STEPS}
          draft={drafts[selectedMacro]}
          setDraft={(draft) => setDraft(selectedMacro, draft)}
          onSave={async (sequence) => {
            await dispatch(
              saveMacroSequence(selectedDevice, selectedMacro, sequence),
            );
            setDraft(selectedMacro);
          }}
          protocol={selectedDevice.protocol}
          isDelaySupported={isDelaySupported}
          usage={<MacroUsage />}
        />
      </EditorCell>
    </>
  );
};

// TODO: these are used in the context that configure.tsx imports menus with props Icon, Title, Pane.
// Should we encapsulate this type and wrap the exports to conform to them?
export const Icon = component;
export const Title = title;
