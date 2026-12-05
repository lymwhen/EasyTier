// Fork-only「帮助/关于」静态内容（结构调整 A1 从 pages/home.vue 原样外置）。仅数据与类型，UI 状态留在页面。

import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { openUrl } from '@tauri-apps/plugin-opener'
// --- 帮助抽屉 UI 状态（A3c 自 home.vue 外置） ---
import { reactive, ref, watch } from 'vue'
import { locale } from './c_common_i18n'

export const ABOUT_EASYTIER_URL = 'https://github.com/EasyTier/EasyTier'
export const ABOUT_WOLPLUS_URL = 'https://github.com/animegasan/luci-app-wolplus'
export const ABOUT_THIS_URL = 'https://github.com/lymwhen/EasyTier'
export const ABOUT_WOLPLUS_DEP_URL = 'https://github.com/lymwhen/luci-app-wolplus'
export const ABOUT_DEPS_RELEASE_URL = 'https://github.com/lymwhen/luci-app-wolplus/releases/latest'
export const ABOUT_APP_RELEASE_URL = 'https://github.com/lymwhen/EasyTier/releases/latest'
export const ABOUT_README_URL = 'https://github.com/lymwhen/luci-app-wolplus#%E5%9B%9B%E5%AE%89%E8%A3%85'
export const ABOUT_EASYTIER_SITE_URL = 'https://easytier.cn'
export const ABOUT_ASSISTANT_URL = 'https://easytier.cn/assistant/'

export const HELP_CFG_WOL = `[[device]]
name = "My PC"
mac = "AA:BB:CC:DD:EE:FF"
ip = "192.168.1.100"
interface = "br-lan"
router_ip = "192.168.1.1"
agent_port = 32249
token = "pc-agent-token"
rdp_user = "your-windows-user"
rdp_password = "your-windows-password"
commands = [
  { name = "Ping", command = "ping -n 4 127.0.0.1", mode = "INSTANT" },
  { name = "Nginx", command = "D:\\tools\\nginx\\nginx.exe", mode = "LONG_RUNNING" },
  { name = "Orca", command = "C:\\Users\\me\\AppData\\Local\\Programs\\orca\\Orca.exe", mode = "INTERACTIVE" },
]`

export const HELP_CFG_LUCI = `[[router]]
name = "Home Router"
ip = "192.168.1.1"
username = "root"
password = ""
rtoken = "app-api-token"`

// Copy-paste catalogue for the command panel, one group per command kind.
export const HELP_CMD_SAMPLES = `commands = [
  # --- instant: returns a readable log ---
  { name = "Ping", command = "ping -n 4 127.0.0.1", mode = "INSTANT" },
  { name = "IP config", command = "ipconfig /all", mode = "INSTANT" },
  { name = "Emby status", command = "sc query Emby", mode = "INSTANT" },
  { name = "Start Emby", command = "net start Emby", mode = "INSTANT" },
  { name = "Processes", command = "tasklist", mode = "INSTANT" },

  # --- service: detached, survives the agent, listed in the task ledger ---
  { name = "Nginx", command = "D:\\\\tools\\\\nginx\\\\nginx.exe", mode = "LONG_RUNNING" },
  { name = "Emby server", command = "C:\\\\emby\\\\EmbyServer.exe -nointeractive", mode = "LONG_RUNNING" },

  # --- desktop app: requires rdp_user, opens inside that user desktop session ---
  { name = "Orca", command = "C:\\\\Users\\\\me\\\\AppData\\\\Local\\\\Programs\\\\orca\\\\Orca.exe", mode = "INTERACTIVE" },
  { name = "VS Code", command = "\"C:\\\\Program Files\\\\Microsoft VS Code\\\\Code.exe\"", mode = "INTERACTIVE" },
]`

// Help content lives here as data so the dialog stays a chip + accordion layout.
// Text is user-facing only: entry points and behaviour, never internal file names.
export type HL = [string, string]
export interface HelpDocCard {
  id: string
  title: HL
  sub?: HL
  badge?: string
  adv?: boolean
  items?: { l: HL, t: HL }[]
  codes?: string[]
  warn?: { l: HL, t: HL, codes?: string[] }
  catalogue?: boolean
  cfg?: 'wol' | 'luci'
  links?: { label: HL, url: string }[]
}
export interface HelpDocTab { id: string, tab: HL, tip: HL, cards: HelpDocCard[] }

export const HELP_DOC: HelpDocTab[] = [
  {
    id: 'pc',
    tab: ['PC', '电脑'],
    tip: ['Everything on this page hinges on "online": the app must reach the agent on the PC and get a 200. Wake goes through the router, everything else straight to the agent.', '本页一切以「在线」为前提：能连上电脑代理并拿到 200 才算在线。开机走路由器，其余直连电脑代理。'],
    cards: [
      {
        id: 'pc_power',
        title: ['Wake / shut down', '开机与关机'],
        sub: ['Magic packet via the router, shutdown via the agent, both confirmed', '经路由器发魔术包开机，经代理关机，均需二次确认'],
        items: [
          { l: ['Entry', '入口'], t: ['The power buttons on the right of each card; shutdown is the red one.', '卡片右侧的电源按钮，关机为红色按钮。'] },
          { l: ['How', '机制'], t: ['Wake sends an etherwake magic packet from the router and only needs the router token; shutdown asks the agent and needs the matching PC token - without one the shutdown button stays grey.', '开机由路由器代发魔术包，只需要路由器令牌；关机由代理执行（5 秒后生效且不可取消），需要与该电脑一致的代理令牌，未配置时关机按钮为灰色。'] },
          { l: ['Status', '状态'], t: ['Amber pulse = waking (up to 150 s), red pulse = shutting down (up to 150 s), green dot = online and controllable.', '橙闪=开机中（最多 150 秒），红闪=关机中（最多 150 秒），绿点=在线且可控。'] },
          { l: ['If nothing happens', '没反应时'], t: ['Check Wake-on-LAN in BIOS/UEFI, and whether the PC sits on another VLAN that never receives the broadcast.', '检查 BIOS/UEFI 是否开启网卡唤醒，以及电脑是否在其他 VLAN 收不到广播。'] },
        ],
      },
      {
        id: 'pc_perf',
        title: ['Performance', '性能监控'],
        sub: ['Live CPU / memory / GPU / disk / NIC charts', 'CPU / 内存 / GPU / 磁盘 / 网卡实时曲线'],
        items: [
          { l: ['Entry', '入口'], t: ['Expand the card and pick Performance; it shares the area with the command list.', '展开卡片后选「性能」，与「命令」共用展开区。'] },
          { l: ['Refresh', '刷新'], t: ['Every 10 seconds, keeping history for the trend lines; the polling pauses whenever the panel is collapsed.', '每 10 秒一次并保留历史形成趋势；收起面板即停止轮询。'] },
          { l: ['Needs', '前提'], t: ['The agent must be online with a matching token — otherwise the chart area stays empty.', '代理需在线且令牌正确，否则图表区无数据。'] },
        ],
      },
      {
        id: 'pc_cmd_instant',
        title: ['Instant commands', '即时类命令'],
        badge: 'INSTANT',
        sub: ['Check a state or read an output; it ends by itself', '查状态、看输出，执行完立刻结束'],
        items: [
          { l: ['Flow', '机制'], t: ['Polls every second, then a sheet with stdout / stderr and a copy button.', '每秒轮询一次，结束后在弹层展示 stdout / stderr 并可复制。'] },
          { l: ['Limits', '超时'], t: ['The agent kills the whole process tree after 15 s; the app stops polling after 30 s.', '代理侧 15 秒强杀整棵进程树；App 侧最多轮询 30 秒。'] },
          { l: ['Examples', '示例'], t: ['', ''] },
        ],
        codes: ['ping -n 4 127.0.0.1', 'sc query Emby', 'net start Emby'],
      },
      {
        id: 'pc_cmd_service',
        title: ['Service commands', '服务类命令'],
        badge: 'LONG_RUNNING',
        sub: ['A daemon that outlives the agent', '常驻后台，脱离父进程独立运行'],
        items: [
          { l: ['Flow', '机制'], t: ['Started detached: it keeps running after the agent and the logon session are gone.', '以脱离父进程方式启动，代理与登录会话退出后依然存活。'] },
          { l: ['Confirm', '确认'], t: ['A 5 second silent check decides success; the process then appears in the task ledger where you can stop it.', '由 5 秒静默校验判定成功；进程随后出现在后台任务台账中，可随时停止。'] },
          { l: ['Examples', '示例'], t: ['', ''] },
        ],
        codes: ['nginx', 'embyserver'],
      },
      {
        id: 'pc_cmd_gui',
        title: ['Desktop app commands', '应用类命令'],
        badge: 'GUI',
        sub: ['Has a window and needs a logged-on user', '带图形界面，需要用户已登录'],
        items: [
          { l: ['Why', '前提'], t: ['The agent runs as a service in session 0, where a window has no desktop. It copies the logged-on user token and starts the process inside that session, so the window lands on the desktop.', '代理是 Session 0 里的服务，图形界面没有可绘制的桌面。它会复制该用户的登录令牌并在其会话里起进程，窗口直接出现在桌面上。'] },
          { l: ['Mode', '用法'], t: ['Pick App as the execution mode and put the full exe path in the command field, arguments allowed - App commands need rdp_user on the device and open inside that user desktop session. Tick Create session when the PC may be unattended.', '执行模式选「应用」，命令栏填 exe 完整路径（可带参数）；应用类命令要求设备已配置 rdp_user，应用会开在该用户的桌面会话里，未配置时无法执行。电脑可能无人登录时，再勾选「创建会话」。'] },
          { l: ['Environment', '环境变量'], t: ['The process gets the environment a real logon builds: machine plus user PATH from the registry, that user USERPROFILE / APPDATA / LOCALAPPDATA / TEMP, and medium integrity - like a double-click.', '进程拿到与登录一致的环境：注册表里的机器 + 用户 PATH、该用户的 USERPROFILE / APPDATA / LOCALAPPDATA / TEMP，以及中等完整性级别，与双击打开一致。'] },
          { l: ['Ledger', '台账'], t: ['The launch is recorded as a process tree, so it keeps showing under Background tasks until it exits, and the whole tree can be stopped from there.', '应用以命令树记账，退出前会一直出现在「后台任务」里，可整棵停止。'] },
          { l: ['Quoting', '路径引号'], t: ['Quote only the executable and write the arguments outside the quotes. Wrapping the whole line makes cmd look for one impossibly long file name and it reports is not recognized; an argument that itself contains spaces gets its own quotes.', '只给可执行文件加引号，参数写在引号外面。把整条命令一起包住，cmd 会当成一个超长文件名去找，直接报 is not recognized；参数本身含空格时，那个参数再单独加引号。'] },
          { l: ['Batch rules', '批处理语义'], t: ['Every command is written into a temporary .bat and run by cmd, so the batch operators all work: & chains commands, | pipes, > redirects, ^ escapes - that is how the explorer restart sample runs two commands at once. A literal percent sign must be written as %%.', '所有命令都是写进临时 .bat 交给 cmd 执行，因此批处理规则同样成立：& 串联命令、| 管道、> 重定向、^ 转义 ——「重启资源管理器」正是靠 & 一次跑两条命令。要输出字面的百分号，需要写成 %%。'] },
          { l: ['Variables', '变量展开'], t: ['In App mode the process inherits that user logon environment, so %LOCALAPPDATA% expands to the user own directory and quoting the whole expanded path is fine. Instant and service commands run in the service account environment, where the same variable points at LocalSystem - use an absolute path there.', '「应用」模式的进程继承该用户的登录环境，%LOCALAPPDATA% 会展开成该用户自己的目录，因此把展开后的完整路径整体加引号是可行的。即时与服务模式跑在服务的账户环境里，同一个变量指向的是系统账户目录，那种场景建议直接写绝对路径。'] },
          { l: ['Needs', '依赖'], t: ['That user needs a session already - logged in physically or brought up with the Session button. Windows Home ships no RDP server, so no remote session there.', '需要该用户已有会话：已物理登录，或先用「会话」按钮拉起。Windows Home 无 RDP 服务端，无法远程建会话。'] },
        ],
        codes: [
          '"C:\\Program Files\\Microsoft VS Code\\Code.exe" --folder "D:\\my project"',
          '"%LOCALAPPDATA%\\Programs\\orca\\Orca.exe"',
        ],
        warn: {
          l: ['Did the window really appear?', '怎么确认真的起来了？'],
          t: ['A green result means the process was created inside that session and survived the first seconds. Exit code 3 is normal: a single-instance app hands the request to the running instance and raises its window.', '绿色结果代表进程已在该会话中创建并活过最初几秒。退出码 3 属正常：单实例程序会把请求转交给已运行的实例并唤起它的窗口。'],
          codes: ['taskkill /IM Orca.exe /F'],
        },
      },
      {
        id: 'pc_session',
        title: ['Desktop session', '创建会话'],
        sub: ['Bring up a user session when nobody is logged in', '在无人登录时把用户会话拉起来'],
        items: [
          { l: ['Entry', '入口'], t: ['The session button at the bottom of the expanded command panel.', '展开「命令」面板底部的「会话」。'] },
          { l: ['Requires', '前置'], t: ['rdp_user names the Windows account whose session is brought up; commands ticking "requires user session" are blocked in their confirmation until it is set.', '设备须先配置 rdp_user，它就是要拉起会话的 Windows 账号；勾选「需要用户会话」的命令同样强制要求，未配置时执行确认会禁用执行。'] },
          { l: ['How', '机制'], t: ['The router performs a silent RDP login on your behalf: NLA stays enabled and the PC needs no change at all.', '由路由器发起一次静默 RDP 登录：NLA 全程保留，电脑侧零改动。'] },
          { l: ['The dialog', '确认框'], t: ['On a single-session machine the other user gets disconnected while their processes keep running; multi-session setups are unaffected.', '单会话主机会断开对方会话（其进程继续运行）；多会话环境互不影响。'] },
          { l: ['Order', '顺序'], t: ['Cold machine: wake → wait until online → session → desktop app. Remote Desktop must be enabled; Windows Home has no RDP server.', '冷启动：开机 → 等在线 → 会话 → 再起应用。前提是本机已开启远程桌面，Windows Home 无服务端不可用。'] },
        ],
      },
      {
        id: 'pc_ledger',
        title: ['Background tasks', '后台任务台账'],
        sub: ['Only the service daemons you started, and you can stop them', '只列服务类命令拉起的常驻进程，可随时停止'],
        items: [
          { l: ['Scope', '范围'], t: ['Every still-running process, without any limit on the count; instant commands appear while they run too.', '只记录仍在运行的进程，数量不设上限；即时命令在执行期间同样可见。'] },
          { l: ['Lifetime', '生命周期'], t: ['Kept in memory: an agent or PC restart clears the list, and a process that exited on its own disappears at once.', '台账在内存中：代理或电脑重启即清零，进程自然退出也会立即消失。'] },
        ],
      },
      {
        id: 'pc_manage',
        title: ['Command list', '命令清单管理'],
        sub: ['Add, edit, reorder, hold arrows to move across pages', '增删改 · 拖动排序 · 悬停箭头跨页'],
        items: [
          { l: ['Entry', '入口'], t: ['Expand the card, then the manage-commands button at the bottom.', '展开卡片后，点底部的「管理命令」。'] },
          { l: ['Per device', '按设备'], t: ['Each machine keeps its own list, so services and paths never mix between PCs.', '每台电脑各自维护一份清单，服务名与路径不会在设备之间串用。'] },
          { l: ['Rules', '规则'], t: ['Drag to reorder, five entries per page with looping arrows; saving is blocked while the name or the command is empty; tapping an entry loads it back into the form for editing.', '可拖动排序，每页 5 条且首尾循环；点击条目回填表单进行修改；名称或命令为空时不允许保存。'] },
        ],
        catalogue: true,
      },
      {
        id: 'pc_fields',
        adv: true,
        title: ['Device fields', '设备字段说明'],
        sub: ['Edited from the settings button at the top-right of the PC page', '在「电脑」页右上角的配置入口里填写'],
        items: [
          { l: ['mac', 'mac'], t: ['Required — the network card the magic packet targets; an entry without it is skipped.', '必填 —— 魔术包目标网卡，缺失时该条设备被忽略。'] },
          { l: ['ip · agent_port', 'ip · agent_port'], t: ['Where the agent is reached for status, performance, shutdown and commands; the port defaults to 32249.', '访问电脑代理的地址与端口，默认 32249，状态、性能、关机、命令都走它。'] },
          { l: ['interface · router_ip', 'interface · router_ip'], t: ['Which router interface sends the packet and which router owns this machine.', '发唤醒包的网口，以及这台电脑归属哪台路由器。'] },
          { l: ['token', 'token'], t: ['Must equal the token in the agent configuration on the PC. Only shutdown, performance, commands and session state need it - the status check is public, so a device without a token still shows as online (and its shutdown button is greyed out).', '需与电脑代理配置文件里的 token 完全一致。只有关机、性能、命令、会话态需要它；状态查询免鉴权，因此留空也能看到在线，只是关机按钮为灰色。'] },
          { l: ['rdp_user · rdp_password', 'rdp_user · rdp_password'], t: ['The Windows credentials used when creating a session. App commands require rdp_user - without it the run confirmation blocks the command.', '创建会话时登录桌面所用的 Windows 凭据；「应用」类命令必须配置 rdp_user，未配置时确认弹窗会禁用执行。'] },
        ],
        cfg: 'wol',
      },
      {
        id: 'pc_faq',
        adv: true,
        title: ['PC page issues', '电脑页常见问题'],
        items: [
          { l: ['Authentication failed', '提示认证失败'], t: ['The two tokens differ — compare the device token with the agent configuration on the PC.', '两端 token 不一致，请比对设备配置里的令牌与电脑代理配置文件。'] },
          { l: ['Offline although powered on', '明明开着却显示离线'], t: ['Wrong ip, port blocked by the Windows firewall, or the agent service is not running.', 'ip 填错、防火墙拦了 32249，或代理服务未运行。'] },
          { l: ['Commands greyed out', '命令置灰'], t: ['The machine is offline by design; wake it first.', '设计上离线就不可点，先开机。'] },
          { l: ['Cancel during a command', '执行中点了取消'], t: ['Only polling stops; the command keeps running on the PC.', '只中断轮询，电脑上的执行继续。'] },
        ],
      },
    ],
  },
  {
    id: 'router',
    tab: ['Router', '路由器'],
    tip: ['This page opens the router admin inside the app, and its settings are what make waking and session creation possible on the PC page.', '本页在 App 内直接打开路由器后台；电脑页的开机与创建会话能力，来自本页的配置。'],
    cards: [
      {
        id: 'rt_panel',
        title: ['Router admin', '在 App 内管理路由器'],
        sub: ['Auto login · multi-router · position memory', '自动登录 · 多路由器 · 位置记忆'],
        items: [
          { l: ['Login', '自动登录'], t: ['Saved credentials log you in automatically; browsing position is restored after a refresh.', '使用保存的账号自动完成登录，刷新后回到上次浏览位置。'] },
          { l: ['Several routers', '多台路由器'], t: ['Switch at the top of the page; each PC points at one of them.', '页面顶部切换；每台电脑各自指明归属的路由器。'] },
          { l: ['Over the tunnel', '隧道访问'], t: ['Remote management needs the meshing connection plus the SOCKS5 proxy setting on the network side.', '异地管理需要先连上组网，并且组网配置里启用了 SOCKS5 代理。'] },
        ],
      },
      {
        id: 'rt_token',
        title: ['Router token', '路由器令牌'],
        sub: ['One string on each side', '两端各填同一个字符串'],
        items: [
          { l: ['On the router', '路由器侧'], t: ['Services → Wake on LAN → the App API token card.', '服务 → 网络唤醒 → App API 令牌 卡片。'] },
          { l: ['In the app', 'App 侧'], t: ['The rtoken field of that router in the settings at the top-right of this page.', '本页右上角配置入口中该路由器的 rtoken 字段。'] },
          { l: ['If they differ', '不一致时'], t: ['Wake and session creation fail with an authentication error; nothing degrades to anonymous access.', '开机与创建会话都会报认证失败，且不会退化为匿名访问。'] },
        ],
      },
      {
        id: 'rt_fields',
        adv: true,
        title: ['Router fields', '路由器字段说明'],
        cfg: 'luci',
        items: [
          { l: ['ip', 'ip'], t: ['LAN address of the router.', '路由器的局域网地址。'] },
          { l: ['username · password', 'username · password'], t: ['Admin credentials, used for the embedded panel.', '后台账号密码，用于内嵌管理页面。'] },
          { l: ['rtoken', 'rtoken'], t: ['The token guarding wake and session requests.', '保护开机与创建会话请求的令牌。'] },
        ],
      },
      {
        id: 'rt_faq',
        adv: true,
        title: ['Router page issues', '路由器页常见问题'],
        items: [
          { l: ['Blank panel', '页面空白'], t: ['Check the address and credentials, and whether the tunnel actually reaches the router.', '确认地址与账号，以及隧道是否真的通到路由器。'] },
          { l: ['Asked to log in again', '反复要求登录'], t: ['The admin session timed out; reopen the page.', '后台会话超时，重新进入本页即可。'] },
        ],
      },
    ],
  },
  {
    id: 'net',
    tab: ['Network', '组网'],
    tip: ['The meshing engine is the official EasyTier, kept in sync on purpose — read its fields on the official site or generate a config with the online assistant.', '组网内核就是官方 EasyTier，本应用刻意保持同步；字段说明请看官网，或直接用在线配置助手生成配置。'],
    cards: [
      {
        id: 'net_use',
        title: ['Connect and switch', '连接与切换'],
        sub: ['P2P first, relay as fallback', '优先直连，自动中继回退'],
        items: [
          { l: ['Entry', '入口'], t: ['Each profile is edited and started from this page; several profiles can coexist.', '本页管理多份网络配置，可随时切换。'] },
          { l: ['Quality', '质量'], t: ['Latency, packet loss and bandwidth are charted and colour-coded; peer entries show P2P or relay.', '延迟、丢包与带宽实时成图并按颜色分级，节点条目标出直连或中继。'] },
          { l: ['Where to learn more', '延伸阅读'], t: ['Field meanings, listeners, subnet proxy and exit node are documented by the official site and the assistant below.', '字段含义、监听、子网代理、出口节点等请见下方的官网与在线助手。'] },
        ],
        links: [
          { label: ['Official docs', '官方文档'], url: ABOUT_EASYTIER_SITE_URL },
          { label: ['Config assistant', '在线配置助手'], url: ABOUT_ASSISTANT_URL },
        ],
      },
      {
        id: 'net_socks',
        title: ['The one local requirement', '本项目唯一要求'],
        sub: ['A SOCKS5 proxy so the other pages work over the tunnel', '必须启用 SOCKS5 代理，否则另两页在隧道下失效'],
        items: [
          { l: ['Why', '原因'], t: ['App traffic bypasses the VPN on purpose, so the router and PC addresses are reached through this proxy.', 'App 流量有意绕开自身 VPN，路由器与电脑地址靠该代理送达。'] },
          { l: ['What to add', '需要添加'], t: ['One line in the network config; the port is yours to choose as long as both sides match.', '在组网配置里加一行即可，端口自定但两端要一致。'] },
          { l: ['Symptom', '典型症状'], t: ['The tunnel looks connected while every PC and router request fails.', '组网显示已连接，但电脑页与路由器页全都连不上。'] },
        ],
        codes: ['socks5_proxy = "socks5://0.0.0.0:32259'],
      },
      {
        id: 'net_faq',
        adv: true,
        title: ['Network issues', '组网常见问题'],
        items: [
          { l: ['Relay only', '一直走中继'], t: ['Usually NAT or firewall traversal; try another protocol or a nearer peer.', '多为 NAT 或穿透问题，可换协议或更近的节点。'] },
          { l: ['No address', '拿不到地址'], t: ['Check the network name and secret against the other side.', '确认网络名与密钥与对端一致。'] },
        ],
      },
    ],
  },
  {
    id: 'app',
    tab: ['Settings', '设置'],
    tip: ['Everything the app stores is local, and this page is where you move it between devices.', '本应用的所有配置都存在本机，本页负责在设备之间搬运。'],
    cards: [
      {
        id: 'set_backup',
        title: ['Export and import', '导出与导入'],
        sub: ['One string carries everything', '一条字符串带走全部配置'],
        items: [
          { l: ['Contains', '内容'], t: ['PCs with their command lists, routers with tokens and credentials, and every network profile.', '电脑设备（含各自的命令清单）、路由器（含令牌与凭据）、以及全部组网配置。'] },
          { l: ['Behaviour', '行为'], t: ['Export writes one string to the clipboard; import reads it back and replaces everything after a confirmation.', '导出写入剪贴板；导入读回后整体覆盖，操作前有二次确认。'] },
          { l: ['Careful', '注意'], t: ['The string holds passwords and tokens in clear text — never paste it into a chat, and clear the clipboard afterwards.', '字符串明文含密码与令牌，不要粘到群聊或云笔记，用完清掉剪贴板。'] },
        ],
      },
      {
        id: 'set_look',
        title: ['Look and behaviour', '外观与行为'],
        sub: ['Theme · language · start page · debug', '主题 · 语言 · 默认首页 · 调试'],
        items: [
          { l: ['Theme', '主题'], t: ['Light, dark or follow the system; dark uses a true black surface and the status bar follows.', '浅色 / 深色 / 跟随系统，深色为纯黑并联动状态栏颜色。'] },
          { l: ['Language', '语言'], t: ['Switches the whole interface instantly.', '切换后全部界面即时生效。'] },
          { l: ['Start page', '默认首页'], t: ['Choose which of the four pages opens first; debug mode adds the request log used when reporting an issue.', '指定启动页；调试模式会输出请求日志，便于反馈问题。'] },
        ],
      },
      {
        id: 'set_perm',
        title: ['Permissions', '首次运行的权限'],
        sub: ['Android needs three grants', 'Android 需要三项授权'],
        items: [
          { l: ['Local network', '本地网络'], t: ['Reach LAN addresses directly; without it status, commands and the router panel all fail while the tunnel still looks fine.', '访问局域网地址。不给就会出现组网看着正常、但状态/命令/后台全失败。'] },
          { l: ['Notifications', '通知'], t: ['Keep the meshing service alive and provide the quick-settings tile.', '保持组网服务常驻，并提供快捷设置磁贴。'] },
          { l: ['VPN', 'VPN'], t: ['Owned by EasyTier, asked once per connect.', '由 EasyTier 发起，每次连接时授权一次。'] },
          { l: ['Desktop', '桌面端'], t: ['No extra permission; the app only makes outbound requests.', '无需额外权限，只发起对外请求。'] },
        ],
      },
      {
        id: 'set_sec',
        title: ['Security', '安全与隐私'],
        sub: ['Nothing leaves the device on its own', '不会主动上传任何东西'],
        items: [
          { l: ['Local only', '只在本地'], t: ['Credentials and configs stay on this device; there is no telemetry and no cloud sync.', '凭据与配置全部留在本机，无统计上报、无云同步。'] },
          { l: ['Token equals access', '令牌即权限'], t: ['Holding the agent token means the holder can shut the PC down and run your commands; holding the router token means waking machines and creating sessions.', '持有代理令牌即可关机并执行你的命令；持有路由器令牌即可唤醒电脑、创建会话。'] },
          { l: ['No filter', '不做过滤'], t: ['Commands run exactly as written, so keep destructive ones out of the list and probe read-only first.', '命令按原样执行，破坏性命令不要入清单，先用只读命令试探。'] },
          { l: ['Plain HTTP', '明文传输'], t: ['Both agents speak HTTP without TLS on purpose — stay inside the LAN or the tunnel and never forward the ports.', '两端接口是刻意不加密的 HTTP，请只在内网或隧道内使用，勿映射到公网。'] },
        ],
      },
      {
        id: 'set_update',
        title: ['Update first', '遇到问题先升级'],
        sub: ['Router, agent and app evolve together', '路由器插件、电脑代理与 App 同步演进'],
        items: [
          { l: ['Why', '原因'], t: ['An older piece may simply lack the endpoint or still use a renamed option, which looks like a failure of the feature.', '较旧的组件可能还没有对应接口，或仍在用改名前的配置项，表现就是功能不可用。'] },
          { l: ['Do', '做法'], t: ['Update the router plugin, replace the PC agent and restart its service, then install the newest app — and retry.', '升级路由器 ipk、替换电脑代理并重启服务、再安装最新 App，然后重新验证。'] },
        ],
        links: [
          { label: ['Dependency releases', '依赖组件下载'], url: ABOUT_DEPS_RELEASE_URL },
          { label: ['Install guide', '安装步骤'], url: ABOUT_README_URL },
          { label: ['App releases', 'App 更新与更新日志'], url: ABOUT_APP_RELEASE_URL },
        ],
      },
    ],
  },
]

// ==================== Help Dialog ====================
export const showHelpDlg = ref(false)
export const showAboutDlg = ref(false)

export async function openHelpUrl(url: string) {
  try {
    await openUrl(url)
  }
  catch {
    window.open(url, '_system')
  }
}

export const helpTab = ref('pc')
export const helpOpen = reactive<Record<string, boolean>>({})
export const hl = (p?: HL) => (!p ? '' : (locale.value === 'cn' ? p[1] : p[0]))
export const helpCardsOf = (id: string) => HELP_DOC.find(x => x.id === id)?.cards ?? []
export const helpTipOf = (id: string) => hl(HELP_DOC.find(x => x.id === id)?.tip)
export const helpCfgOf = (c: HelpDocCard) => (c.cfg === 'luci' ? HELP_CFG_LUCI : HELP_CFG_WOL)
export function toggleHelpCard(id: string) {
  helpOpen[id] = !helpOpen[id]
}

// Folding state is not remembered: every card starts collapsed next time.
watch(showHelpDlg, (v) => {
  if (!v) {
    for (const k of Object.keys(helpOpen))
      delete helpOpen[k]
  }
})

export const copiedIdx = ref<string | number>('')
export async function copyHelpCfg(text: string, idx: string | number) {
  try {
    await writeText(text)
    copiedIdx.value = idx
    setTimeout(() => { copiedIdx.value = -1 }, 2000)
  }
  catch {
    /* ignore */
  }
}

export function setShowHelpDlg(v: boolean) {
  showHelpDlg.value = v
}

export function setShowAboutDlg(v: boolean) {
  showAboutDlg.value = v
}

export function setHelpTab(v: string) {
  helpTab.value = v
}
