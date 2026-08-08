# LibampKeyboardController（AMP v4）

`LibampKeyboardController` 是配置器侧的 AMP v4 基类。具体键盘控制器继承它并提供
设备 VID/PID、默认配置数组和键盘布局。

协议的完整定义见
[amp_protocol_vnext.md](../../../../../oholeo-keyboard-v2-firmware/lib/libamp/docs/amp_protocol_vnext.md)。

## 通信模型

- 物理传输当前使用 WebHID，每个 Report 为 64 字节。
- AMP 逻辑消息使用 12 字节 Header 和 `payload_len`，Raw HID 尾部补零不属于消息。
- 每次连接生成非零随机 `session_id`，第一条请求必须是 `CONTROL_HELLO`。
- 请求以 `session_id + request_id + channel + opcode` 严格匹配响应。
- 超时重试复用同一个 `request_id`；请求按 stop-and-wait 顺序执行。
- HELLO 会协商两个方向的 Payload 上限，Object 和 Debug 分块按协商值计算。

关闭标签页、主动断开或物理断开时，控制器会移除监听器、拒绝待处理请求、清空任务
队列并废弃当前 Session。重新连接一定建立新的 Session，不复用上一次传输状态。

## 配置读写

配置不再通过多个独立 Packet 拼接，而是一个版本化的 `AMPC` 对象：

- `read_data()` 通过 `OPEN_READ / READ / CLOSE_READ` 读取同一不可变快照；
- `save()` 通过 `OPEN_WRITE / WRITE / COMMIT` 写入整个配置；设备声明
  `OBJECT_ATOMIC_COMMIT` 能力时才保证原子替换；
- 每个对象携带 Revision；设备声明 `OBJECT_CRC32` 能力时，上位机才发送并校验
  CRC32。旧 Revision 保存会收到 `STALE_REVISION`；
- AdvancedKey 记录采用 `AdvancedKeyConfiguration` 的 22 字节布局；
- DynamicKey v1 Payload 采用当前 `DynamicKey` 的 56 字节布局；
- 未知 Section、未知 DynamicKey 记录会按长度跳过；
- 已知定长记录读取已知前缀并跳过新增的尾部字段。

脚本源码和字节码也使用 Object Service，不再依赖 LargeTransfer。

`read_config()`、`read_advanced_keys()`、`read_keymap()` 等旧的分组 API 仍保留给现有 UI
调用，但在 AMP v4 中它们读取或保存的是完整配置对象，不再发送分组 Packet。

## 任务恢复

完整读取和完整保存各自被视为一个任务：

- 读取期间收到当前配置变化事件，会中止当前对象事务并从头读取；
- 保存期间收到变化事件，会完成清理后从头保存，不插入读取任务；
- 读取和保存的重试次数分别由 `READ_TASK_RETRY_COUNT` 和
  `SAVE_TASK_RETRY_COUNT` 定义；
- Object Chunk、Commit 等普通请求还有独立的超时重试；
- 保存成功后产生的同 Revision 事件不会触发重复读取。

控制器通过以下事件通知界面：

| 事件 | 含义 |
| --- | --- |
| `updateDataStart` | 开始完整读取 |
| `updateData` | 新配置已完整应用到本地缓存 |
| `updateDataEnd` | 本次读取结束，无论成功或失败 |
| `updateDataError` | HELLO 或读取任务最终失败 |
| `deviceDisconnected` | 设备物理断开 |
| `updateDebugData` | 收到 Debug 数据 |
| `consoleData` | 收到 Console 数据 |

## Debug 与 Console

Debug 和 Console 是 Session 级订阅，不写入配置文件。新 Session 建立后，
`read_data()` 会根据界面缓存的开关重新订阅。它们使用低优先级 Stream Event，不能阻塞
请求响应、配置变化事件或 Object Commit。

## 具体键盘控制器

派生类至少需要：

1. 实现 `detect()`，匹配 VID、PID 和 Raw HID usage page；
2. 在 `reset_to_default()` 中按固件实际数量创建 AdvancedKey、RGB、Keymap、
   DynamicKey 和 Macro 数组；
3. 实现 `get_layout_json()`；
4. 设置 `feature` 中的 RGB 和脚本能力。

设备返回的固件版本、Profile 数量和能力以 HELLO 为准。固件与配置器必须同时使用
AMP v4；本实现没有 AMP v3 兼容层。
