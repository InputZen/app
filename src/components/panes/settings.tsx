import {useEffect, useState} from 'react';
import {Pane} from './pane';
import styled from 'styled-components';
import {
  ControlRow,
  Label,
  Detail,
  Grid,
  MenuCell,
  Row,
  IconContainer,
  SpanOverflowCell,
} from './grid';
import {AccentSlider} from '../inputs/accent-slider';
import {useDispatch} from 'react-redux';
import {useAppSelector} from 'src/store/hooks';
import {
  getShowDesignTab,
  getShowConsoleTab,
  getShowDesignTabConfirmationNotice,
  getDisableFastRemap,
  getShowSliderValuesMode,
  toggleCreatorMode,
  toggleConsoleTab,
  toggleFastRemap,
  updateShowSliderValuesMode,
  getThemeMode,
  toggleThemeMode,
  getThemeName,
  getRenderMode,
  setShowDesignTabConfirmationNotice,
} from 'src/store/settingsSlice';
import {AccentSelect} from '../inputs/accent-select';
import {THEME_LABELS} from 'src/utils/themes';
import {MenuContainer} from './configure-panes/custom/menu-generator';
import {MenuTooltip} from '../inputs/tooltip';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {faLock, faToolbox} from '@fortawesome/free-solid-svg-icons';
import {getSelectedConnectedDevice} from 'src/store/devicesSlice';
import {ErrorMessage} from '../styled';
import {webGLIsAvailable} from 'src/utils/test-webgl';
import {useTranslation} from 'react-i18next';
import {MessageDialog} from '../inputs/message-dialog';

const Container = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0 12px;
`;

const LockedText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--color_label-highlighted);
  svg {
    font-size: 14px;
    color: var(--color_label);
  }
`;

// A setting that is fixed for now: shown as text, not as a control
const LockedValue: React.FC<React.PropsWithChildren> = ({children}) => {
  const {t} = useTranslation();
  return (
    <LockedText>
      {children}
      <FontAwesomeIcon icon={faLock} title={t('Locked')} />
    </LockedText>
  );
};

const DiagnosticContainer = styled(Container)`
  margin-top: 20px;
  padding-top: 20px;
`;

const SettingsErrorMessage = styled(ErrorMessage)`
  margin: 0;
  font-style: italic;
`;

export const Settings = () => {
  const {t} = useTranslation();
  const dispatch = useDispatch();
  const showDesignTab = useAppSelector(getShowDesignTab);
  const showConsoleTab = useAppSelector(getShowConsoleTab);
  const showDesignTabConfirmationNotice = useAppSelector(
    getShowDesignTabConfirmationNotice,
  );
  const disableFastRemap = useAppSelector(getDisableFastRemap);
  const ShowSliderValuesMode = useAppSelector(getShowSliderValuesMode);
  const themeMode = useAppSelector(getThemeMode);
  const themeName = useAppSelector(getThemeName);
  const renderMode = useAppSelector(getRenderMode);
  const selectedDevice = useAppSelector(getSelectedConnectedDevice);

  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showDesignTabNotice, setShowDesignTabNotice] = useState(false);

  useEffect(() => {
    if (showDesignTabConfirmationNotice) {
      setShowDesignTabNotice(true);
      dispatch(setShowDesignTabConfirmationNotice(false));
    }
  }, [dispatch, showDesignTabConfirmationNotice]);

  const themeLabel = t(
    THEME_LABELS[themeName] ?? themeName.replaceAll('_', ' '),
  );

  const ShowSliderModeOptions = webGLIsAvailable
    ? [
        {
          label: t('Slider Only'),
          value: 'Slider Only',
        },
        {
          label: t('Slider & Show Value'),
          value: 'Slider & Show Value',
        },
        {
          label: t('Slider & Input Field'),
          value: 'Slider & Input Field',
        },
      ]
    : [{label: t('Slider Only'), value: 'Slider Only'}];
  const showSliderModeDefaultValue = ShowSliderModeOptions.find(
    (opt) => opt.value === ShowSliderValuesMode,
  );

  return (
    <Pane>
      <Grid style={{overflow: 'hidden'}}>
        <MenuCell style={{pointerEvents: 'all', borderTop: 'none'}}>
          <MenuContainer>
            <Row $selected={true}>
              <IconContainer>
                <FontAwesomeIcon icon={faToolbox} />
                <MenuTooltip>{t('General')}</MenuTooltip>
              </IconContainer>
            </Row>
          </MenuContainer>
        </MenuCell>
        <SpanOverflowCell style={{flex: 1, borderWidth: 0}}>
          <Container>
            <ControlRow>
              <Label>{t('Show Design tab')}</Label>
              <Detail>
                <AccentSlider
                  onChange={() => dispatch(toggleCreatorMode())}
                  isChecked={showDesignTab}
                />
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Show HID Console tab')}</Label>
              <Detail>
                <AccentSlider
                  onChange={() => dispatch(toggleConsoleTab())}
                  isChecked={showConsoleTab}
                />
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Fast Key Mapping')}</Label>
              <Detail>
                <AccentSlider
                  onChange={() => dispatch(toggleFastRemap())}
                  isChecked={!disableFastRemap}
                />
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Slider Mode')}</Label>
              <Detail>
                <AccentSelect
                  defaultValue={showSliderModeDefaultValue}
                  options={ShowSliderModeOptions}
                  onChange={(option: any) => {
                    option && dispatch(updateShowSliderValuesMode(option.value));
                  }}
                />
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Light Mode')}</Label>
              <Detail>
                <AccentSlider
                  onChange={() => dispatch(toggleThemeMode())}
                  isChecked={themeMode === 'light'}
                />
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Keycap Theme')}</Label>
              <Detail>
                <LockedValue>{themeLabel}</LockedValue>
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Render Mode')}</Label>
              <Detail>
                <LockedValue>{t(renderMode)}</LockedValue>
              </Detail>
            </ControlRow>
            <ControlRow>
              <Label>{t('Show Diagnostic Information')}</Label>

              <Detail>
                {selectedDevice ? (
                  <AccentSlider
                    onChange={() => setShowDiagnostics(!showDiagnostics)}
                    isChecked={showDiagnostics}
                  />
                ) : (
                  <SettingsErrorMessage>
                    {t('Requires connected device')}
                  </SettingsErrorMessage>
                )}
              </Detail>
            </ControlRow>
          </Container>
          <MessageDialog
            isOpen={showDesignTabNotice}
            onConfirm={() => setShowDesignTabNotice(false)}
            confirmLabel="OK"
          >
            {t(
              "You didn't click \"Confirm\". To enable the Design tab, you must confirm first.",
            )}
          </MessageDialog>
          {showDiagnostics && selectedDevice ? (
            <DiagnosticContainer>
              <ControlRow>
                <Label>{t('VIA Firmware Protocol')}</Label>
                <Detail>{selectedDevice.protocol}</Detail>
              </ControlRow>
            </DiagnosticContainer>
          ) : null}
        </SpanOverflowCell>
      </Grid>
    </Pane>
  );
};
