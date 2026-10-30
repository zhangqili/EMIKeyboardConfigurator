import { h, defineComponent, type Component } from 'vue';
import {
  Keycode,
  MouseKeycode,
  ConsumerKeycode,
  SystemRawKeycode,
  KeyboardKeycode,
  GamepadKeycode,
  KeyModifier,
  DynamicKeyType
} from 'emi-keyboard-controller';
import {
  KeyboardReturnOutlined,
  BackspaceOutlined,
  KeyboardTabOutlined,
  SpaceBarOutlined,
  ArrowUpwardOutlined,
  ArrowDownwardOutlined,
  ArrowBackOutlined,
  ArrowForwardOutlined,
  VolumeUpOutlined,
  VolumeDownOutlined,
  VolumeOffOutlined,
  PlayArrowOutlined,
  PauseOutlined,
  SkipNextOutlined,
  SkipPreviousOutlined,
  StopOutlined,
  FastForwardOutlined,
  FastRewindOutlined,
  FiberManualRecordOutlined,
  EjectOutlined,
  ShuffleOutlined,
  Brightness7Outlined,
  Brightness4Outlined,
  PowerSettingsNewOutlined,
  BedtimeOutlined,
  WbSunnyOutlined,
  RestartAltOutlined,
  EmailOutlined,
  CalculateOutlined,
  FolderOpenOutlined,
  LockOutlined,
  TuneOutlined,
  SettingsOutlined,
  MicOutlined,
  KeyboardOutlined,
  SearchOutlined,
  HomeOutlined,
  RefreshOutlined,
  SaveOutlined,
  PrintOutlined,
  UndoOutlined,
  ContentCopyOutlined,
  ContentCutOutlined,
  ContentPasteOutlined,
  HelpOutlineOutlined,
  PhotoCameraOutlined,
  AppsOutlined,
  MenuOutlined,
  AddOutlined,
  CloseOutlined,
  ExitToAppOutlined,
  FullscreenOutlined,
  MinimizeOutlined,
  InfoOutlined,
  SelectAllOutlined,
  BookmarkBorderOutlined,
  DashboardOutlined,
  RestoreOutlined,
  LightbulbOutlined,
  NorthOutlined,
  SouthOutlined,
  WestOutlined,
  EastOutlined,
  MouseOutlined,
  KeyboardDoubleArrowUpOutlined,
  KeyboardDoubleArrowDownOutlined,
  KeyboardDoubleArrowLeftOutlined,
  KeyboardDoubleArrowRightOutlined,
  LinearScaleOutlined,
  TouchAppOutlined,
  ToggleOnOutlined,
  CompareArrowsOutlined,
  ExtensionOutlined
} from '@vicons/material';
import { LogoWindows } from '@vicons/ionicons5';

export const dynamicKeyIconMap: Partial<Record<DynamicKeyType, Component>> = {
  [DynamicKeyType.DynamicKeyStroke]: LinearScaleOutlined,
  [DynamicKeyType.DynamicKeyModTap]: TouchAppOutlined,
  [DynamicKeyType.DynamicKeyToggleKey]: ToggleOnOutlined,
  [DynamicKeyType.DynamicKeyMutex]: CompareArrowsOutlined,
};

export function getDynamicKeyIcon(type?: number): Component {
  return (type === undefined ? undefined : dynamicKeyIconMap[type as DynamicKeyType]) ?? ExtensionOutlined;
}

export const keycodeIconMap: Partial<Record<Keycode, Component>> = {
  [Keycode.Enter]: KeyboardReturnOutlined,
  [Keycode.Backspace]: BackspaceOutlined,
  [Keycode.Tab]: KeyboardTabOutlined,
  [Keycode.Spacebar]: SpaceBarOutlined,
  [Keycode.UpArrow]: ArrowUpwardOutlined,
  [Keycode.DownArrow]: ArrowDownwardOutlined,
  [Keycode.LeftArrow]: ArrowBackOutlined,
  [Keycode.RightArrow]: ArrowForwardOutlined,
  [Keycode.KeypadEnter]: KeyboardReturnOutlined,
  [Keycode.PrintScreen]: PhotoCameraOutlined,
  [Keycode.Pause]: PauseOutlined,
  [Keycode.Undo]: UndoOutlined,
  [Keycode.Cut]: ContentCutOutlined,
  [Keycode.Copy]: ContentCopyOutlined,
  [Keycode.Paste]: ContentPasteOutlined,
  [Keycode.Find]: SearchOutlined,
  [Keycode.Mute]: VolumeOffOutlined,
  [Keycode.VolumeUp]: VolumeUpOutlined,
  [Keycode.VolumeDown]: VolumeDownOutlined,
  [Keycode.Help]: HelpOutlineOutlined,
  [Keycode.Menu]: MenuOutlined,
  [Keycode.Stop]: StopOutlined,
  [Keycode.Power]: PowerSettingsNewOutlined,
  [Keycode.Application]: AppsOutlined,
};

export const mouseIconMap: Partial<Record<MouseKeycode, Component>> = {
  // 鼠标按键
  [MouseKeycode.MouseLButton]: MouseOutlined,
  [MouseKeycode.MouseRButton]: MouseOutlined,
  [MouseKeycode.MouseMButton]: MouseOutlined,
  [MouseKeycode.MouseForward]: ArrowForwardOutlined,
  [MouseKeycode.MouseBack]: ArrowBackOutlined,

  // 滚轮滚动（双箭头专属图标）
  [MouseKeycode.MouseWheelUp]: KeyboardDoubleArrowUpOutlined,
  [MouseKeycode.MouseWheelDown]: KeyboardDoubleArrowDownOutlined,
  [MouseKeycode.MouseWheelLeft]: KeyboardDoubleArrowLeftOutlined,
  [MouseKeycode.MouseWheelRight]: KeyboardDoubleArrowRightOutlined,

  // 指针移动（指南针/位移专用方向图标）
  [MouseKeycode.MouseMoveUp]: NorthOutlined,
  [MouseKeycode.MouseMoveDown]: SouthOutlined,
  [MouseKeycode.MouseMoveLeft]: WestOutlined,
  [MouseKeycode.MouseMoveRight]: EastOutlined,
};

export const consumerIconMap: Partial<Record<ConsumerKeycode, Component>> = {
  [ConsumerKeycode.ConsumerSnapshot]: PhotoCameraOutlined,
  [ConsumerKeycode.ConsumerBrightnessUp]: Brightness7Outlined,
  [ConsumerKeycode.ConsumerBrightnessDown]: Brightness4Outlined,
  [ConsumerKeycode.ConsumerTransportRecord]: FiberManualRecordOutlined,
  [ConsumerKeycode.ConsumerTransportFastForward]: FastForwardOutlined,
  [ConsumerKeycode.ConsumerTransportRewind]: FastRewindOutlined,
  [ConsumerKeycode.ConsumerTransportNextTrack]: SkipNextOutlined,
  [ConsumerKeycode.ConsumerTransportPrevTrack]: SkipPreviousOutlined,
  [ConsumerKeycode.ConsumerTransportStop]: StopOutlined,
  [ConsumerKeycode.ConsumerTransportEject]: EjectOutlined,
  [ConsumerKeycode.ConsumerTransportRandomPlay]: ShuffleOutlined,
  [ConsumerKeycode.ConsumerTransportStopEject]: StopOutlined,
  [ConsumerKeycode.ConsumerTransportPlayPause]: PlayArrowOutlined,
  [ConsumerKeycode.ConsumerAudioMute]: VolumeOffOutlined,
  [ConsumerKeycode.ConsumerAudioVolUp]: VolumeUpOutlined,
  [ConsumerKeycode.ConsumerAudioVolDown]: VolumeDownOutlined,
  [ConsumerKeycode.ConsumerAlCcConfig]: TuneOutlined,
  [ConsumerKeycode.ConsumerAlEmail]: EmailOutlined,
  [ConsumerKeycode.ConsumerAlCalculator]: CalculateOutlined,
  [ConsumerKeycode.ConsumerAlLocalBrowser]: FolderOpenOutlined,
  [ConsumerKeycode.ConsumerAlLock]: LockOutlined,
  [ConsumerKeycode.ConsumerAlControlPanel]: SettingsOutlined,
  [ConsumerKeycode.ConsumerAlAssistant]: MicOutlined,
  [ConsumerKeycode.ConsumerAlKeyboardLayout]: KeyboardOutlined,
  [ConsumerKeycode.ConsumerAcNew]: AddOutlined,
  [ConsumerKeycode.ConsumerAcOpen]: FolderOpenOutlined,
  [ConsumerKeycode.ConsumerAcClose]: CloseOutlined,
  [ConsumerKeycode.ConsumerAcExit]: ExitToAppOutlined,
  [ConsumerKeycode.ConsumerAcMaximize]: FullscreenOutlined,
  [ConsumerKeycode.ConsumerAcMinimize]: MinimizeOutlined,
  [ConsumerKeycode.ConsumerAcSave]: SaveOutlined,
  [ConsumerKeycode.ConsumerAcPrint]: PrintOutlined,
  [ConsumerKeycode.ConsumerAcProperties]: InfoOutlined,
  [ConsumerKeycode.ConsumerAcUndo]: UndoOutlined,
  [ConsumerKeycode.ConsumerAcCopy]: ContentCopyOutlined,
  [ConsumerKeycode.ConsumerAcCut]: ContentCutOutlined,
  [ConsumerKeycode.ConsumerAcPaste]: ContentPasteOutlined,
  [ConsumerKeycode.ConsumerAcSelectAll]: SelectAllOutlined,
  [ConsumerKeycode.ConsumerAcFind]: SearchOutlined,
  [ConsumerKeycode.ConsumerAcSearch]: SearchOutlined,
  [ConsumerKeycode.ConsumerAcHome]: HomeOutlined,
  [ConsumerKeycode.ConsumerAcBack]: ArrowBackOutlined,
  [ConsumerKeycode.ConsumerAcForward]: ArrowForwardOutlined,
  [ConsumerKeycode.ConsumerAcStop]: StopOutlined,
  [ConsumerKeycode.ConsumerAcRefresh]: RefreshOutlined,
  [ConsumerKeycode.ConsumerAcBookmarks]: BookmarkBorderOutlined,
  [ConsumerKeycode.ConsumerAcDesktopShowAllWindows]: DashboardOutlined,
};

export const systemIconMap: Partial<Record<SystemRawKeycode, Component>> = {
  [SystemRawKeycode.SystemPowerDown]: PowerSettingsNewOutlined,
  [SystemRawKeycode.SystemSleep]: BedtimeOutlined,
  [SystemRawKeycode.SystemWakeUp]: WbSunnyOutlined,
  [SystemRawKeycode.SystemRestart]: RestartAltOutlined,
};

export const keyboardOpIconMap: Partial<Record<KeyboardKeycode, Component>> = {
  [KeyboardKeycode.KeyboardReboot]: RestartAltOutlined,
  [KeyboardKeycode.KeyboardFactoryReset]: RestoreOutlined,
  [KeyboardKeycode.KeyboardSave]: SaveOutlined,
  [KeyboardKeycode.KeyboardRgbBrightnessUp]: LightbulbOutlined,
  [KeyboardKeycode.KeyboardRgbBrightnessDown]: LightbulbOutlined,
};

// 自定义游戏手柄专用 SVG 图标组件（纯单色设计，字符非斜体，自适应主题色）

// 通用字体定义：严谨确保字符为非斜体正体 (normal)，跨平台无衬线字族
const GAMEPAD_FONT_FAMILY = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// 1. 动作按键 (ABXY: 纯单色线框实体圆形按键，正体无斜体居中字符)
function createGamepadABXYIcon(letter: string): Component {
  return defineComponent({
    name: `Gamepad_ABXY_${letter}`,
    render() {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, [
        h('circle', {
          cx: '12',
          cy: '12',
          r: '9.5',
          stroke: 'currentColor',
          'stroke-width': '1.6',
          fill: 'currentColor',
          'fill-opacity': '0.1'
        }),
        h('text', {
          x: '12',
          y: '12',
          'dominant-baseline': 'central',
          'text-anchor': 'middle',
          'font-family': GAMEPAD_FONT_FAMILY,
          'font-style': 'normal',
          'font-weight': 'bold',
          'font-size': '11.5px',
          fill: 'currentColor'
        }, letter)
      ]);
    }
  });
}

// 2. 十字方向键 (D-Pad: 纯单色十字轮廓，激活分支包含实体指示箭头，纯单色设计)
function createGamepadDpadIcon(dir: 'up' | 'down' | 'left' | 'right'): Component {
  return defineComponent({
    name: `Gamepad_Dpad_${dir}`,
    render() {
      const crossPath = 'M 9 2.5 H 15 A 1 1 0 0 1 16 3.5 V 8 H 20.5 A 1 1 0 0 1 21.5 9 V 15 A 1 1 0 0 1 20.5 16 H 16 V 20.5 A 1 1 0 0 1 15 21.5 H 9 A 1 1 0 0 1 8 20.5 V 16 H 3.5 A 1 1 0 0 1 2.5 15 V 9 A 1 1 0 0 1 3.5 8 H 8 V 3.5 A 1 1 0 0 1 9 2.5 Z';
      
      let activeArmPath = '';
      let arrowPath = '';
      if (dir === 'up') {
        activeArmPath = 'M 8 8 H 16 V 3.5 A 1 1 0 0 0 15 2.5 H 9 A 1 1 0 0 0 8 3.5 Z';
        arrowPath = 'M 12 4 L 14.8 7.5 H 9.2 Z';
      } else if (dir === 'down') {
        activeArmPath = 'M 8 16 H 16 V 20.5 A 1 1 0 0 1 15 21.5 H 9 A 1 1 0 0 1 8 20.5 Z';
        arrowPath = 'M 12 20 L 14.8 16.5 H 9.2 Z';
      } else if (dir === 'left') {
        activeArmPath = 'M 8 8 V 16 H 3.5 A 1 1 0 0 1 2.5 15 V 9 A 1 1 0 0 1 3.5 8 Z';
        arrowPath = 'M 4 12 L 7.5 9.2 V 14.8 Z';
      } else {
        activeArmPath = 'M 16 8 V 16 H 20.5 A 1 1 0 0 0 21.5 15 V 9 A 1 1 0 0 0 20.5 8 Z';
        arrowPath = 'M 20 12 L 16.5 9.2 V 14.8 Z';
      }

      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, [
        // 十字底座轮廓
        h('path', {
          d: crossPath,
          fill: 'currentColor',
          'fill-opacity': '0.08',
          stroke: 'currentColor',
          'stroke-width': '1.4',
          'stroke-linejoin': 'round'
        }),
        // 激活分支填充浅色高亮
        h('path', {
          d: activeArmPath,
          fill: 'currentColor',
          'fill-opacity': '0.25'
        }),
        // 激活分支内的同色实体方向三角
        h('path', {
          d: arrowPath,
          fill: 'currentColor'
        }),
        // 中心凹陷定位点
        h('circle', {
          cx: '12',
          cy: '12',
          r: '1.8',
          fill: 'currentColor',
          'fill-opacity': '0.3'
        })
      ]);
    }
  });
}

// 3. 肩键 (LB / RB: 手柄肩部不对称弧形造型，正体无斜体字符)
function createGamepadBumperIcon(side: 'LB' | 'RB'): Component {
  return defineComponent({
    name: `Gamepad_Bumper_${side}`,
    render() {
      const d = side === 'LB'
        ? 'M 2.5 11.5 C 2.5 7 6 5.5 10.5 5.5 H 20.5 A 1.5 1.5 0 0 1 22 7 V 15.5 A 1.5 1.5 0 0 1 20.5 17 H 5.5 C 3.5 17 2.5 15.5 2.5 11.5 Z'
        : 'M 21.5 11.5 C 21.5 7 18 5.5 13.5 5.5 H 3.5 A 1.5 1.5 0 0 0 2 7 V 15.5 A 1.5 1.5 0 0 0 3.5 17 H 18.5 C 20.5 17 21.5 15.5 21.5 11.5 Z';
      
      const textX = side === 'LB' ? '12.5' : '11.5';

      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, [
        h('path', {
          d,
          fill: 'currentColor',
          'fill-opacity': '0.1',
          stroke: 'currentColor',
          'stroke-width': '1.6',
          'stroke-linejoin': 'round'
        }),
        h('text', {
          x: textX,
          y: '11.8',
          'dominant-baseline': 'central',
          'text-anchor': 'middle',
          'font-family': GAMEPAD_FONT_FAMILY,
          'font-style': 'normal',
          'font-weight': 'bold',
          'font-size': '9.5px',
          fill: 'currentColor'
        }, side)
      ]);
    }
  });
}

// 4. 扳机键 (LT / RT: 垂直下挂弧度扳机勾与模拟量压力指示，正体无斜体字符)
function createGamepadTriggerIcon(side: 'LT' | 'RT', isAnalog = false): Component {
  return defineComponent({
    name: `Gamepad_Trigger_${side}${isAnalog ? '_Analog' : ''}`,
    render() {
      const isLeft = side === 'LT';
      
      const triggerPath = isLeft
        ? (isAnalog
            ? 'M 3.5 5.5 H 14.5 C 15.5 5.5 16 6.3 15.5 7.5 L 13.5 13.5 C 12.5 17 10.5 20.5 7.5 20.5 C 5 20.5 3.5 18.5 3.5 16 V 6.5 C 3.5 6 3.5 5.5 3.5 5.5 Z'
            : 'M 4.5 5.5 H 16.5 C 17.5 5.5 18 6.5 17.5 8 L 15.5 14 C 14.5 17.5 12.5 20.5 9.5 20.5 C 7 20.5 5.5 18.5 5.5 16 V 7 C 5.5 6 5 5.5 4.5 5.5 Z')
        : (isAnalog
            ? 'M 20.5 5.5 H 9.5 C 8.5 5.5 8 6.3 8.5 7.5 L 10.5 13.5 C 11.5 17 13.5 20.5 16.5 20.5 C 19 20.5 20.5 18.5 20.5 16 V 6.5 C 20.5 6 20.5 5.5 20.5 5.5 Z'
            : 'M 19.5 5.5 H 7.5 C 6.5 5.5 6 6.5 6.5 8 L 8.5 14 C 9.5 17.5 11.5 20.5 14.5 20.5 C 17 20.5 18.5 18.5 18.5 16 V 7 C 18.5 6 19 5.5 19.5 5.5 Z');

      const textX = isLeft
        ? (isAnalog ? '8.5' : '10.5')
        : (isAnalog ? '15.5' : '13.5');

      const children = [
        // 顶部扳机固定支架
        h('rect', {
          x: '2',
          y: '3',
          width: '20',
          height: '2.5',
          rx: '1.25',
          fill: 'currentColor',
          'fill-opacity': '0.25'
        }),
        // 下拉扳机勾主体
        h('path', {
          d: triggerPath,
          fill: 'currentColor',
          'fill-opacity': '0.1',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          'stroke-linejoin': 'round'
        }),
        // 扳机文字
        h('text', {
          x: textX,
          y: '11.8',
          'dominant-baseline': 'central',
          'text-anchor': 'middle',
          'font-family': GAMEPAD_FONT_FAMILY,
          'font-style': 'normal',
          'font-weight': 'bold',
          'font-size': '8.5px',
          fill: 'currentColor'
        }, side)
      ];

      // 模拟量扳机：展示3段递增压力指示条
      if (isAnalog) {
        if (isLeft) {
          children.push(
            h('rect', { x: '16.5', y: '16.5', width: '3.5', height: '1.8', rx: '0.9', fill: 'currentColor' }),
            h('rect', { x: '16.5', y: '12.5', width: '5', height: '1.8', rx: '0.9', fill: 'currentColor' }),
            h('rect', { x: '16.5', y: '8.5', width: '6.5', height: '1.8', rx: '0.9', fill: 'currentColor' })
          );
        } else {
          children.push(
            h('rect', { x: '4', y: '16.5', width: '3.5', height: '1.8', rx: '0.9', fill: 'currentColor' }),
            h('rect', { x: '2.5', y: '12.5', width: '5', height: '1.8', rx: '0.9', fill: 'currentColor' }),
            h('rect', { x: '1', y: '8.5', width: '6.5', height: '1.8', rx: '0.9', fill: 'currentColor' })
          );
        }
      }

      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, children);
    }
  });
}

// 5. 摇杆按下 (LS / RS: 带有防滑刻度与凹面同心圆的实体摇杆帽，正体无斜体字符)
function createGamepadStickClickIcon(stick: 'LS' | 'RS'): Component {
  return defineComponent({
    name: `Gamepad_Stick_Click_${stick}`,
    render() {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, [
        h('circle', {
          cx: '12',
          cy: '12',
          r: '9.8',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          fill: 'currentColor',
          'fill-opacity': '0.08'
        }),
        h('circle', {
          cx: '12',
          cy: '12',
          r: '6.8',
          stroke: 'currentColor',
          'stroke-width': '1.2',
          'stroke-opacity': '0.35',
          fill: 'none'
        }),
        // 四向防滑纹理刻度线
        h('line', { x1: '12', y1: '2.2', x2: '12', y2: '4.8', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }),
        h('line', { x1: '12', y1: '19.2', x2: '12', y2: '21.8', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }),
        h('line', { x1: '2.2', y1: '12', x2: '4.8', y2: '12', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }),
        h('line', { x1: '19.2', y1: '12', x2: '21.8', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }),
        h('text', {
          x: '12',
          y: '12',
          'dominant-baseline': 'central',
          'text-anchor': 'middle',
          'font-family': GAMEPAD_FONT_FAMILY,
          'font-style': 'normal',
          'font-weight': 'bold',
          'font-size': '9px',
          fill: 'currentColor'
        }, stick)
      ]);
    }
  });
}

// 6. 摇杆方向推拉 (L / R 摇杆 + 清晰的推杆方向粗箭头，正体无斜体字符)
function createGamepadStickMoveIcon(stick: 'L' | 'R', dir: 'up' | 'down' | 'left' | 'right'): Component {
  return defineComponent({
    name: `Gamepad_Stick_Move_${stick}_${dir}`,
    render() {
      let arrowPath = '';
      if (dir === 'up') {
        arrowPath = 'M 12 1.5 L 16.5 6.5 H 13.5 V 8.5 H 10.5 V 6.5 H 7.5 Z';
      } else if (dir === 'down') {
        arrowPath = 'M 12 22.5 L 16.5 17.5 H 13.5 V 15.5 H 10.5 V 17.5 H 7.5 Z';
      } else if (dir === 'left') {
        arrowPath = 'M 1.5 12 L 6.5 7.5 V 10.5 H 8.5 V 13.5 H 6.5 V 16.5 Z';
      } else {
        arrowPath = 'M 22.5 12 L 17.5 7.5 V 10.5 H 15.5 V 13.5 H 17.5 V 16.5 Z';
      }

      return h('svg', {
        viewBox: '0 0 24 24',
        width: '1em',
        height: '1em',
        fill: 'none'
      }, [
        h('circle', {
          cx: '12',
          cy: '12',
          r: '6.5',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          fill: 'currentColor',
          'fill-opacity': '0.1'
        }),
        h('text', {
          x: '12',
          y: '12',
          'dominant-baseline': 'central',
          'text-anchor': 'middle',
          'font-family': GAMEPAD_FONT_FAMILY,
          'font-style': 'normal',
          'font-weight': 'bold',
          'font-size': '9px',
          fill: 'currentColor'
        }, stick),
        h('path', {
          d: arrowPath,
          fill: 'currentColor'
        })
      ]);
    }
  });
}

// 7. 菜单键 (Xbox Menu / Start: 经典圆形三横线菜单键，纯单色)
const GamepadMenuIcon: Component = defineComponent({
  name: 'Gamepad_Menu_Start',
  render() {
    return h('svg', {
      viewBox: '0 0 24 24',
      width: '1em',
      height: '1em',
      fill: 'none'
    }, [
      h('circle', {
        cx: '12',
        cy: '12',
        r: '9.5',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        fill: 'currentColor',
        'fill-opacity': '0.08'
      }),
      h('rect', { x: '6.5', y: '8', width: '11', height: '1.8', rx: '0.9', fill: 'currentColor' }),
      h('rect', { x: '6.5', y: '11.1', width: '11', height: '1.8', rx: '0.9', fill: 'currentColor' }),
      h('rect', { x: '6.5', y: '14.2', width: '11', height: '1.8', rx: '0.9', fill: 'currentColor' })
    ]);
  }
});

// 8. 视图键 (Xbox View / Back: 官方双层重叠窗口按键，纯单色)
const GamepadViewIcon: Component = defineComponent({
  name: 'Gamepad_View_Back',
  render() {
    return h('svg', {
      viewBox: '0 0 24 24',
      width: '1em',
      height: '1em',
      fill: 'none'
    }, [
      h('circle', {
        cx: '12',
        cy: '12',
        r: '9.5',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        fill: 'currentColor',
        'fill-opacity': '0.08'
      }),
      // 后方小窗口
      h('rect', {
        x: '9.5',
        y: '7.5',
        width: '7',
        height: '5.5',
        rx: '1',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        fill: 'none'
      }),
      // 前方小窗口
      h('rect', {
        x: '7',
        y: '10.5',
        width: '7',
        height: '5.5',
        rx: '1',
        stroke: 'currentColor',
        'stroke-width': '1.3',
        fill: 'currentColor',
        'fill-opacity': '0.35'
      })
    ]);
  }
});

// 9. 导航键 (Xbox Guide / Home: 标志性 Xbox X 微标按键，纯单色)
const GamepadGuideIcon: Component = defineComponent({
  name: 'Gamepad_Guide_Home',
  render() {
    return h('svg', {
      viewBox: '0 0 24 24',
      width: '1em',
      height: '1em',
      fill: 'none'
    }, [
      h('circle', {
        cx: '12',
        cy: '12',
        r: '9.5',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        fill: 'currentColor',
        'fill-opacity': '0.08'
      }),
      h('g', {
        transform: 'translate(4.5, 4.5) scale(0.0293)',
        fill: 'currentColor'
      }, [
        h('path', {
          d: 'M126.8 248.3c39.7-58.6 77.9-92.8 77.9-92.8s-42.1-48.9-92.8-67.4l-3.3-.8A224.13 224.13 0 0 0 77.2 391c0-4.4.6-70.3 49.6-142.7z'
        }),
        h('path', {
          d: 'M480 256a223.71 223.71 0 0 0-76.6-168.7l-3.2.9c-50.7 18.5-92.9 67.4-92.9 67.4s38.2 34.2 77.9 92.8c49 72.4 49.6 138.3 49.5 142.7A222.8 222.8 0 0 0 480 256z'
        }),
        h('path', {
          d: 'M201.2 80.9c29.3 13.1 54.6 34.6 54.6 34.6s25.5-21.4 54.8-34.6c36.8-16.5 64.9-11.3 72.3-9.5 a224.06 224.06 0 0 0-253.8 0c7.2-1.8 35.2-7.1 72.1 9.5z'
        }),
        h('path', {
          d: 'M358.7 292.9C312.4 236 255.8 199 255.8 199s-56.3 37-102.7 93.9c-39.8 48.9-54.6 84.8-62.6 107.8l-1.3 4.8a224 224 0 0 0 333.6 0l-1.4-4.8c-8-23-22.9-58.9-62.7-107.8z'
        })
      ])
    ]);
  }
});

export const gamepadIconMap: Partial<Record<GamepadKeycode, Component>> = {
  // 动作键 (纯单色线框实体圆形按键，正体非斜体字母)
  [GamepadKeycode.GamepadA]: createGamepadABXYIcon('A'),
  [GamepadKeycode.GamepadB]: createGamepadABXYIcon('B'),
  [GamepadKeycode.GamepadX]: createGamepadABXYIcon('X'),
  [GamepadKeycode.GamepadY]: createGamepadABXYIcon('Y'),

  // 十字键 (D-Pad 十字造型，纯单色激活分支与实体箭头)
  [GamepadKeycode.GamepadUp]: createGamepadDpadIcon('up'),
  [GamepadKeycode.GamepadDown]: createGamepadDpadIcon('down'),
  [GamepadKeycode.GamepadLeft]: createGamepadDpadIcon('left'),
  [GamepadKeycode.GamepadRight]: createGamepadDpadIcon('right'),

  // 肩键与扳机 (LB/RB 肩部弧形键, LT/RT 扳机勾与模拟量压力指示，正体非斜体)
  [GamepadKeycode.GamepadLB]: createGamepadBumperIcon('LB'),
  [GamepadKeycode.GamepadRB]: createGamepadBumperIcon('RB'),
  [GamepadKeycode.GamepadLT]: createGamepadTriggerIcon('LT', false),
  [GamepadKeycode.GamepadRT]: createGamepadTriggerIcon('RT', false),
  [GamepadKeycode.GamepadLTAnalog]: createGamepadTriggerIcon('LT', true),
  [GamepadKeycode.GamepadRTAnalog]: createGamepadTriggerIcon('RT', true),

  // 控制与菜单 (官方标准 Menu 菜单, View 视图, Guide 导航按键，纯单色)
  [GamepadKeycode.GamepadStart]: GamepadMenuIcon,
  [GamepadKeycode.GamepadBack]: GamepadViewIcon,
  [GamepadKeycode.GamepadGuide]: GamepadGuideIcon,

  // 摇杆按压 (LS/RS 4向防滑纹理摇杆帽，正体非斜体)
  [GamepadKeycode.GamepadLS]: createGamepadStickClickIcon('LS'),
  [GamepadKeycode.GamepadRS]: createGamepadStickClickIcon('RS'),

  // 左摇杆推杆方向 (L 摇杆 + 明确指向箭头，正体非斜体)
  [GamepadKeycode.GamepadLeftXPositive]: createGamepadStickMoveIcon('L', 'right'),
  [GamepadKeycode.GamepadLeftXNegaitve]: createGamepadStickMoveIcon('L', 'left'),
  [GamepadKeycode.GamepadLeftYPositive]: createGamepadStickMoveIcon('L', 'up'),
  [GamepadKeycode.GamepadLeftYNegaitve]: createGamepadStickMoveIcon('L', 'down'),

  // 右摇杆推杆方向 (R 摇杆 + 明确指向箭头，正体非斜体)
  [GamepadKeycode.GamepadRightXPositive]: createGamepadStickMoveIcon('R', 'right'),
  [GamepadKeycode.GamepadRightXNegative]: createGamepadStickMoveIcon('R', 'left'),
  [GamepadKeycode.GamepadRightYPositive]: createGamepadStickMoveIcon('R', 'up'),
  [GamepadKeycode.GamepadRightYNegative]: createGamepadStickMoveIcon('R', 'down'),
};

export const modifierIconMap: Partial<Record<KeyModifier, Component>> = {
  [KeyModifier.KeyLeftGui]: LogoWindows,
  [KeyModifier.KeyRightGui]: LogoWindows,
};

export function getKeycodeIcon(key: number | string): Component | undefined {
  return keycodeIconMap[Number(key) as Keycode];
}

export function getMouseIcon(key: number | string): Component | undefined {
  return mouseIconMap[Number(key) as MouseKeycode];
}

export function getConsumerIcon(key: number | string): Component | undefined {
  return consumerIconMap[Number(key) as ConsumerKeycode];
}

export function getSystemIcon(key: number | string): Component | undefined {
  return systemIconMap[Number(key) as SystemRawKeycode];
}

export function getKeyboardOpIcon(key: number | string): Component | undefined {
  return keyboardOpIconMap[Number(key) as KeyboardKeycode];
}

export function getGamepadIcon(key: number | string): Component | undefined {
  return gamepadIconMap[Number(key) as GamepadKeycode];
}

export function getModifierIcon(key: number | string): Component | undefined {
  return modifierIconMap[Number(key) as KeyModifier];
}

export const shiftCharMap: Partial<Record<Keycode, string>> = {
  [Keycode.Key1]: '!',
  [Keycode.Key2]: '@',
  [Keycode.Key3]: '#',
  [Keycode.Key4]: '$',
  [Keycode.Key5]: '%',
  [Keycode.Key6]: '^',
  [Keycode.Key7]: '&',
  [Keycode.Key8]: '*',
  [Keycode.Key9]: '(',
  [Keycode.Key0]: ')',
  [Keycode.Minus]: '_',
  [Keycode.Equal]: '+',
  [Keycode.LeftBrace]: '{',
  [Keycode.RightBrace]: '}',
  [Keycode.Backslash]: '|',
  [Keycode.Semicolon]: ':',
  [Keycode.Apostrophe]: '"',
  [Keycode.Grave]: '~',
  [Keycode.Comma]: '<',
  [Keycode.Dot]: '>',
  [Keycode.Slash]: '?',
  [Keycode.NonUsHash]: '~',
  [Keycode.NonUsBackslash]: '|',
};

export function getShiftChar(key: number | string): string | undefined {
  return shiftCharMap[Number(key) as Keycode];
}

