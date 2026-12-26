# Changelog

## [0.1.5](https://github.com/amitray007/headroom/compare/macos-v0.1.4...macos-v0.1.5) (2026-12-26)


### Bug Fixes

* correct stale numbers, lost sign-ins, missed alerts and unsafe resets ([778d161](https://github.com/amitray007/headroom/commit/778d161e19792f022188c4f3c619105dedd11927))
* keep the Mac app reading while a notification prompt waits ([d69fa6b](https://github.com/amitray007/headroom/commit/d69fa6b5991bf7cbb5328112c64c6b7e967d04e9))
* leave hidden accounts out of Mac widgets and keep urgent ones ([f15c37b](https://github.com/amitray007/headroom/commit/f15c37b90c708e57ea27f4f4afdb7cd4e29d426c))
* **mac:** close setup reliably, unblur Settings titles, one dashboard button ([2626516](https://github.com/amitray007/headroom/commit/2626516e39e5c545a3eaeca9a48bb31734f6d1f3))
* **mac:** close setup reliably, unblur Settings titles, one dashboard button ([9fb5498](https://github.com/amitray007/headroom/commit/9fb549821c4baec2d8faf4a60d60982afd7a4aab))
* **mac:** dark popover, visible pairing code, clearer Sources and Share window ([af62cd7](https://github.com/amitray007/headroom/commit/af62cd7d400f90008058f03360a52dc1303ef3b9))
* **mac:** friction found on a fresh Mac install ([b6f1fd3](https://github.com/amitray007/headroom/commit/b6f1fd36f479716909d8c0ba872fb0fe816630a3))
* **mac:** keep source tokens in a file so updates stop asking for the login password ([e0ac698](https://github.com/amitray007/headroom/commit/e0ac698b619a601a08fad2378edc96364ba51699))
* **mac:** stop the login password prompt after every update ([70e1fbb](https://github.com/amitray007/headroom/commit/70e1fbbc8b3410b61500a5c77f18aef6a4955103))
* mark readings that are not current on the Mac and rank by least room ([5cf78d6](https://github.com/amitray007/headroom/commit/5cf78d6b4aff4752e7ffc76557c1261e56029dfe))
* put the reading's time on Mac share pictures ([2850e7d](https://github.com/amitray007/headroom/commit/2850e7d9111505c4f816dce57efa70fae2c177fe))
* rank the tightest Mac slot by the earliest run-out, then least room ([d6ec598](https://github.com/amitray007/headroom/commit/d6ec598ca1b35760a3d5cd55e84c167d1d5e2c7f))
* read the changed Mac preferences without shadowing them ([c88fa1d](https://github.com/amitray007/headroom/commit/c88fa1d424245c1625b2d3cf6d7bb0fe8bbbb591))
* regenerate the Mac contract and fixtures for the feed changes ([78daa43](https://github.com/amitray007/headroom/commit/78daa436aa74f5c584a0b1b008a85504004a691b))
* reopen the Mac app only after its version changed ([e6ed6a0](https://github.com/amitray007/headroom/commit/e6ed6a0578fe951f790501f3e3c5debc7ce21225))
* **view-model:** name the expiring Claude credits and never show a raw metric key ([63d18f6](https://github.com/amitray007/headroom/commit/63d18f62ef5ab8114c86606bb48a0b0be59e6191))

## [0.1.4](https://github.com/amitray007/headroom/compare/macos-v0.1.3...macos-v0.1.4) (2026-12-11)


### Features

* name each Claude reset grant by the limit it clears ([7168f73](https://github.com/amitray007/headroom/commit/7168f73a4454a4ed4d7b4ff1c112a93c0f5b160f))
* name each Claude reset grant by the limit it clears ([5812b7c](https://github.com/amitray007/headroom/commit/5812b7cd85a91efd470872d95f503b78d75bf8b5))

## [0.1.3](https://github.com/amitray007/headroom/compare/macos-v0.1.2...macos-v0.1.3) (2026-11-07)


### Features

* **macos:** move the notification dot to the menu bar icon's corner ([ca84113](https://github.com/amitray007/headroom/commit/ca8411317fb4bc401261d423b542fa67c17e85d8))
* put the menu bar dot on the icon's corner as a badge ([8b7119a](https://github.com/amitray007/headroom/commit/8b7119a33ce3b3f697b124e0dec282469323b509))


### Bug Fixes

* keep the menu bar dot off the readings it sat on ([dc07e8f](https://github.com/amitray007/headroom/commit/dc07e8fc4311b6ff73bdf352b93edb225f126d29))

## [0.1.2](https://github.com/amitray007/headroom/compare/macos-v0.1.1...macos-v0.1.2) (2026-11-06)


### Bug Fixes

* hide the Mac Settings title bar background that frosts on hover ([ec5b359](https://github.com/amitray007/headroom/commit/ec5b359b406a072e256b2f00fba09617e7268bbd))
* keep Mac Settings pane titles out of the frosted title bar ([7b698b6](https://github.com/amitray007/headroom/commit/7b698b6859eddee43ca9b2e3d0be9b8a0b18953f))
* keep the Mac Settings pane title readable when hovering the title bar ([dfaa461](https://github.com/amitray007/headroom/commit/dfaa461339537d448d8d38d587a4db6ec02ff345))
* lead the Mac app with Claude's all-models weekly, as the dashboard does ([b9e9de5](https://github.com/amitray007/headroom/commit/b9e9de5d19d71f605897c4f09fc6f0bfeff8d13e))
* mark Claude model weeklies as parts of the all-models weekly ([1538545](https://github.com/amitray007/headroom/commit/153854596b83de6ca5bf77d3f9a255129b7b4053))
* stop the Mac Settings title bar frosting on hover ([01171db](https://github.com/amitray007/headroom/commit/01171dbdb6194120dd1a9b54a953b66ea1d7d9c6))

## [0.1.1](https://github.com/amitray007/headroom/compare/macos-v0.1.0...macos-v0.1.1) (2026-11-03)


### Features

* add Mac core package and app skeleton ([5b518e3](https://github.com/amitray007/headroom/commit/5b518e3c75494866f26e64e1636252243023ebbe))
* add Mac desktop widgets and notification banners ([7558e57](https://github.com/amitray007/headroom/commit/7558e57f38b757f507c99e53db89f8d9b040dc75))
* add Mac menu bar mark styles ([46ae266](https://github.com/amitray007/headroom/commit/46ae2665f96f4316342bbb7a76486a7e9aaad739))
* add Mac release pipeline and Homebrew cask ([20f65af](https://github.com/amitray007/headroom/commit/20f65afc073531a85ed98902de37ced1f1903fb7))
* add native Mac popover and Settings ([020a004](https://github.com/amitray007/headroom/commit/020a00473bb7a63e1b100ecfe68b9b443109589c))
* add Privacy Mode, Demo Mode, a source selector and motion to the Mac app ([c346a74](https://github.com/amitray007/headroom/commit/c346a7499ff00f4f5ac7b08a372c1cbfa2b35b07))
* add read-only Mac app feed and generated API contract ([9707c79](https://github.com/amitray007/headroom/commit/9707c79fccc5f3dff5cb2e21adfa5ca714fd42ff))
* add the connect-an-account art for the Mac popover ([e8fa365](https://github.com/amitray007/headroom/commit/e8fa365f42a135dd24c6f76197aa16eed10af7cc))
* add the device pairing contract for Headroom for Mac ([f848782](https://github.com/amitray007/headroom/commit/f848782b8550dda3c8f7644e9c3a63b3c6f5b8dc))
* add the Mac app feed and its generated API contract ([653af79](https://github.com/amitray007/headroom/commit/653af79cc0ac851492964666d5408e23902d0584))
* choose widget accounts and limits in the Mac app's Settings ([b8703a6](https://github.com/amitray007/headroom/commit/b8703a6b7133d1acc4ce61072102e85cfb89e43f))
* count the Mac's last check live and make its cadence a setting ([90c95bc](https://github.com/amitray007/headroom/commit/90c95bc950c9ad712d7c2961183a632f003cf899))
* cut the Mac account list through a row to show there is more ([b409650](https://github.com/amitray007/headroom/commit/b409650571d9b9ae65c41330daaeae6c6916e772))
* draw the Mac footer menus in the popover ([6045067](https://github.com/amitray007/headroom/commit/60450678e085d132d9d0fce423a443cfabcb2b90))
* draw the Mac More menu in the popover ([d90aa34](https://github.com/amitray007/headroom/commit/d90aa343f61c1261d54fb9d9383e544b41236158))
* draw the Mac widgets as the round 10 Ledger ([5047575](https://github.com/amitray007/headroom/commit/504757546dc8e5ab65732ef16fa6dc3426d06606))
* give Mac notification permission its own card ([9db357b](https://github.com/amitray007/headroom/commit/9db357b564d3303ebce13077d945268316d61ca6))
* give Mac Settings an About pane and move refresh rows to Sources ([d12a377](https://github.com/amitray007/headroom/commit/d12a377bfcbd5d160015c2a24af46a7ca2887417))
* give the Mac app its icon ([7e2c0f4](https://github.com/amitray007/headroom/commit/7e2c0f4a1678d9e666b8ae9e1adda03d866d3251))
* let a Mac token change Refresh Every ([897805b](https://github.com/amitray007/headroom/commit/897805b8de96efd0fd8849113ee40faf58df41f2))
* let a Mac token change Refresh Every ([8857e14](https://github.com/amitray007/headroom/commit/8857e14f8018bee246e570ec4ca0b024112f5202))
* let the Mac menu bar show up to three accounts ([079d645](https://github.com/amitray007/headroom/commit/079d645957ca3f09c007aab760e8bf8b52a0d42c))
* **mac:** find This Mac's server on its candidate ports ([90eb797](https://github.com/amitray007/headroom/commit/90eb7972fa28a891c0ba67efe870c5233d226d6e))
* match the Mac Menu Bar settings to the round 8b mockup ([183d5e8](https://github.com/amitray007/headroom/commit/183d5e86beace2b914073f42730a9510d145bff8))
* match the Mac Settings window to the web dashboard ([0ee23f3](https://github.com/amitray007/headroom/commit/0ee23f34797e1367d383363cc4fbe7077495155d))
* move Mac share to the footer and add a More menu ([27d329c](https://github.com/amitray007/headroom/commit/27d329c148ddddf29900ba5c9cf1d8bcaf944f24))
* pick the limit a Mac share shows ([17389ec](https://github.com/amitray007/headroom/commit/17389ec60634fc18bee9bc1c81188a5dd3135704))
* preview and test Mac notification banners in Settings ([1fc51b7](https://github.com/amitray007/headroom/commit/1fc51b73bb3d4e39ef869ded96f0013207bb428d))
* preview the Large and Extra large widgets in Settings ([00b60a2](https://github.com/amitray007/headroom/commit/00b60a22f25bf5b8636a4b16fd288f09d80a465b))
* rebuild Mac popover from round 6 design ([3739eaf](https://github.com/amitray007/headroom/commit/3739eafc66eb2147a768c2d283486e86510ce2cb))
* redesign Mac notices and move Open dashboard to the footer ([1707707](https://github.com/amitray007/headroom/commit/1707707266fcdcd6ba3e6c8515b0892177ce7bf5))
* say which side to update when a Mac and a server do not match ([6243bc6](https://github.com/amitray007/headroom/commit/6243bc6d4a3f1c5bed730f81fb50d094b7b3335b))
* set each server's Refresh Every from the Mac app ([d1167d6](https://github.com/amitray007/headroom/commit/d1167d6bca88a77cb98ade1b2f5501b57141dd75))
* set up Headroom on the Mac in one click and connect without a token ([d6475fe](https://github.com/amitray007/headroom/commit/d6475fee3e82f95748bd88bafdb5c17adcfcafa4))
* set up Headroom on this Mac and connect by approving in the browser ([89ef30d](https://github.com/amitray007/headroom/commit/89ef30df75f867dce84a0bb355aecec7c8d06798))
* share a snapshot of the Mac app's limits ([9478d75](https://github.com/amitray007/headroom/commit/9478d75463c1ed6069572a25c3ac5e7fd3f6bffb))
* share notice reads with the server and keep the Mac menu bar readable ([76e38fd](https://github.com/amitray007/headroom/commit/76e38fd7b7ad854280d90dfa55f7c3ac185d9ca8))
* show Mac limits as room left or share used ([6c63fe0](https://github.com/amitray007/headroom/commit/6c63fe015120ae32c52323313bc4c6273c907cf2))
* show Mac notification permission beside the test banner ([c1a330a](https://github.com/amitray007/headroom/commit/c1a330ac7014a95c5c303fb414c5ca6f8439f85c))
* show the demo accounts in Mac widgets during Demo Mode ([e6a4a49](https://github.com/amitray007/headroom/commit/e6a4a491d691363f026b1c563cdd19f268e23ce9))
* show the Mac popover as one ledger row per account ([49f7e2a](https://github.com/amitray007/headroom/commit/49f7e2aee707ef30dfa1c3818838f52afc3e6eb1))
* start a local Headroom server from the Mac app ([e6b34ca](https://github.com/amitray007/headroom/commit/e6b34ca3d762012724bfb69e5e8434b719e3c261))
* sync notification read state through the server ([d9c8ac7](https://github.com/amitray007/headroom/commit/d9c8ac7806a562bb249ef5c7fb55f074661af5aa))
* sync notification read state through the server ([22d94dc](https://github.com/amitray007/headroom/commit/22d94dcb8dfe373d7e3935f421e2f8c1764592b2))
* tell the Mac app owner about new versions and update through Homebrew ([fd113bb](https://github.com/amitray007/headroom/commit/fd113bb97abe356f683cb0ffb45c69964aa2798f))
* tighten the Mac popover toolbar and use an Atom refresh spinner ([2616318](https://github.com/amitray007/headroom/commit/261631892d91931cab2ff222e76c0ff32835e1c5))
* toggle a Mac notice's read state with one click ([41277a8](https://github.com/amitray007/headroom/commit/41277a8e1b5efcaa9f363f7ab1bc762254175891))
* use the Porcelain Mac app icon ([be3348d](https://github.com/amitray007/headroom/commit/be3348d0a576599300e7c2f153829fcba048aedc))


### Bug Fixes

* align the Settings sidebar with the pane title ([a3449d5](https://github.com/amitray007/headroom/commit/a3449d5bf2d37668d6fd3e6099873dd2c6851fa8))
* bring back Mac notice illustrations and center empty states ([187b7d0](https://github.com/amitray007/headroom/commit/187b7d0ea34f2efa09c8445b5db09f2c9ede5e5b))
* build the Mac fixtures with the notice read set from main ([73a7335](https://github.com/amitray007/headroom/commit/73a7335e96d30455b98267d706d7ebee86989f77))
* call the Mac notices page Notifications ([c18f747](https://github.com/amitray007/headroom/commit/c18f74724702855bd97ec5c211faa82e90ebfc6e))
* drop a Mac feed cache saved in an older shape ([069f8ee](https://github.com/amitray007/headroom/commit/069f8eea0722fa10d63396603dfd297e6d23e80e))
* drop the closing description from Settings panes ([fca16cc](https://github.com/amitray007/headroom/commit/fca16cc20ccd75f1ee2b59b43ec91440448a95f7))
* drop the extra padding around the menu bar item ([5c0cd73](https://github.com/amitray007/headroom/commit/5c0cd7378adc1307d8c9d8c49ef737fa50cba01b))
* emit Refresh Every as an enum in the app contract ([013ed10](https://github.com/amitray007/headroom/commit/013ed1004e334d4372e1ba9b7e0aaff9a5f8cba4))
* fill the Mac Settings window and round credit balances ([0f4396a](https://github.com/amitray007/headroom/commit/0f4396abcd837200f78277c6050e80146c90a759))
* fit the Ledger widgets to real accounts ([ebbb2af](https://github.com/amitray007/headroom/commit/ebbb2aff61bc88037f1e230b9c0d9f7032cd9e39))
* give the popover limits the space an extra does not need ([e9127b4](https://github.com/amitray007/headroom/commit/e9127b4c073cbe77f1b8647b15a712ba59fa0caa))
* hide the Settings window title ([90f70b3](https://github.com/amitray007/headroom/commit/90f70b3f3505df5b834e7aed24542efb9ee4def5))
* keep a developer's Headroom settings out of the server the Mac app sets up ([157f91e](https://github.com/amitray007/headroom/commit/157f91ea7b2bfccb7f369566b1b497e6e7929840))
* keep the Logo unread dot in its corner for every mark style ([3ccd22d](https://github.com/amitray007/headroom/commit/3ccd22d9ac60f02c5da57e2e0fe02df92a2052c6))
* keep the Mac menu bar dot's ring inside the label ([9ffa540](https://github.com/amitray007/headroom/commit/9ffa5404cb1374554f557487a507e13e1ffa21c3))
* keep the Mac popover one size when switching to Notices ([3dd4982](https://github.com/amitray007/headroom/commit/3dd49820f03b30dc84af8076fde48df20e449fbb))
* keep the widget age whole beside a long account name ([7b9361b](https://github.com/amitray007/headroom/commit/7b9361bece2904182176d8fe5286a7ed62fb0790))
* keep the Widgets settings pane inside its window ([71621bc](https://github.com/amitray007/headroom/commit/71621bc87e024918251f81b813e66a71d9d1ba63))
* let the System theme follow macOS again ([d59e0a0](https://github.com/amitray007/headroom/commit/d59e0a00c43c2099da2f78cbf2b671ae65588788))
* **mac:** ship a Demo Mode feed the app can decode ([433f7ba](https://github.com/amitray007/headroom/commit/433f7baa538acb9e46fb334c59bc15c366569983))
* **mac:** ship a Demo Mode feed the app can decode ([cdb7acf](https://github.com/amitray007/headroom/commit/cdb7acfa9e06058d7b1b8692b59b01d2a0f251ff))
* make Mac app motion shorter and bounce-free ([17c5d8e](https://github.com/amitray007/headroom/commit/17c5d8eea1a6fcb52452b61bcb94e0cd628ba6fc))
* make Mac widget choices stick and fix the CI type-check timeout ([468c35d](https://github.com/amitray007/headroom/commit/468c35d1dc9f817bb90d7f9a12cbcead93f7396b))
* name the Mac Settings account pane Accounts ([62f78f6](https://github.com/amitray007/headroom/commit/62f78f62f984a6d674f10d3a48a3a71f2d7b4a7a))
* name the source on a Mac account only when another source has its twin ([f659772](https://github.com/amitray007/headroom/commit/f659772fb6fe14685b00a32d4f44e9ad192eab56))
* open the Mac More menu under its button ([e65503a](https://github.com/amitray007/headroom/commit/e65503a48d63943e1a29e4de7c086afc8f872d29))
* open This Mac's pages on localhost and treat a 405 as a server without pairing ([b7a87dd](https://github.com/amitray007/headroom/commit/b7a87dd5f6722e1ab17be3c501233dd3d4388ca2))
* pad the Mac popover toolbar buttons evenly ([84c4447](https://github.com/amitray007/headroom/commit/84c4447e484ae8a73b7d8c9d68e0e8fb33bb12dd))
* place the Mac Settings traffic lights without a toolbar ([97ab89f](https://github.com/amitray007/headroom/commit/97ab89f70ddaf59eda9114741b6a4b773a242b5e))
* put Settings first in the Mac More menu and drop the ellipsis from Check for Updates ([ed150a2](https://github.com/amitray007/headroom/commit/ed150a23ecc1b8217f97f661b810ab9156018c9f))
* put the account name under the provider when there is no email ([48c0d78](https://github.com/amitray007/headroom/commit/48c0d78526bd3c5e0ab12ad5f5f0a6e09ae29b85))
* rewrite the Mac app's own login item when starting its server ([0661eb2](https://github.com/amitray007/headroom/commit/0661eb240bc2e693c031b371d872ea3526749f87))
* shorten the Mac update card notes ([ba6b5be](https://github.com/amitray007/headroom/commit/ba6b5be507f8a781a7d07f085fde92d73cbb8c18))
* show only the logo in the menu bar until there is a reading ([23d5b42](https://github.com/amitray007/headroom/commit/23d5b423e1e0e18c6ef53725d6aa14b9e15630f3))
* trim the room after the last Mac account row ([d18f831](https://github.com/amitray007/headroom/commit/d18f8314c61fcfa69348fcff40bd6ec93b7f2a79))
* use the open-elsewhere glyph on the Mac Open dashboard button ([aa7a02f](https://github.com/amitray007/headroom/commit/aa7a02f8aecee658bdf9bbf9edc22bb8796b7dbb))
* write the widget cache where the widget reads it ([4e79c88](https://github.com/amitray007/headroom/commit/4e79c88654f96c664018d30c4dab880ec4bde2be))


### Performance Improvements

* build Mac popover rows once and draw forecast cells as shapes ([041984d](https://github.com/amitray007/headroom/commit/041984d88fc75d66c79ec5e6d0ee60f351e8d87b))
* cut Mac popover render cost and cap the account list ([708ae1a](https://github.com/amitray007/headroom/commit/708ae1a15215c78f1c2f3b160bb250a5be4f209e))
* keep Mac list scrolling state-free and draw the menu label once ([b0e9727](https://github.com/amitray007/headroom/commit/b0e97279e6f312213268988cd506a0ad302c6b8d))
* keep Mac popover scrolling free of per-frame filters and hover ([7f6c850](https://github.com/amitray007/headroom/commit/7f6c8506b1ebd67366f2bc4c690e3374bde96ce2))
* redraw only the part of the Mac popover that changed ([4ffdca9](https://github.com/amitray007/headroom/commit/4ffdca9865b202bc9952d6a38fc8a780f7ca6fcf))
* reload Mac widgets only when they have something new ([553148f](https://github.com/amitray007/headroom/commit/553148f9e5afbeda4c999e528ec9280f6703845d))
* stop background updates stalling the Mac popover ([b4b79cb](https://github.com/amitray007/headroom/commit/b4b79cbe1b517ef6e638359912a96d3e3ec3e0fa))
* stop the Mac popover laying itself out on every animation frame ([ed009ff](https://github.com/amitray007/headroom/commit/ed009ff914ab94e1915f4a63d162f250d178ff70))
* track pointer once per list and draw Settings previews once ([88c359b](https://github.com/amitray007/headroom/commit/88c359b3eb90db6ec73cdde9500a7dc24eef45c6))

## Changelog

Release-please maintains the release entries for Headroom for Mac.
