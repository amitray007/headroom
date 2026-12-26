# Changelog

## [0.1.21](https://github.com/amitray007/headroom/compare/v0.1.20...v0.1.21) (2026-12-26)


### Features

* make Analytics readable with a Dashboard and a Forecast, and keep the old reports as Legacy ([564ea4a](https://github.com/amitray007/headroom/commit/564ea4a17408e17b24dbe9bdd2b0d47b0c54cb1d))
* one forecast chart per account, and Analytics cards that are never blank ([7a2e4c9](https://github.com/amitray007/headroom/commit/7a2e4c9e13687e5f6a13ae23157ff79c2018e89d))
* **scheduler:** calibrate each account's refresh interval from slow-downs ([e51db42](https://github.com/amitray007/headroom/commit/e51db428ce6e374e50156c516750504a5245df83))
* **scheduler:** calibrate each account's refresh interval from slow-downs ([1f396b6](https://github.com/amitray007/headroom/commit/1f396b6200bde76cee15c8bbcdaab3b3ec10804e))
* **server:** add headroom reset-password ([66e0d6d](https://github.com/amitray007/headroom/commit/66e0d6d179a7183c9a5461a64ba7a8e8e6be8019))
* switch between the new and legacy Analytics in Settings ([101594b](https://github.com/amitray007/headroom/commit/101594b91ba407740f47155fe683cd7507177b1f))
* **web:** give every account its own forecast chart ([bb6c3d0](https://github.com/amitray007/headroom/commit/bb6c3d02995d55d1690a29024b1d23c2f8591c04))
* **web:** give phones a native layout ([3ee479c](https://github.com/amitray007/headroom/commit/3ee479c7fd247e5cdcb3312a327c652fbc0f1924))
* **web:** give phones a native layout ([19e1994](https://github.com/amitray007/headroom/commit/19e19941757b48a6686ab5699b8e2d129a06d6c3))
* **web:** replace the Analytics reports with a Dashboard and a Forecast ([1fba8c1](https://github.com/amitray007/headroom/commit/1fba8c186480b39ac63570c2b3f993f7fc9d53aa))
* **web:** show an account's slowed refresh interval on its card ([8089c96](https://github.com/amitray007/headroom/commit/8089c96433fd1bdd6bbbf3f3de0d7d9f44681687))


### Bug Fixes

* add one Wallet row when two keys of a team see the same top-up ([e7523f1](https://github.com/amitray007/headroom/commit/e7523f15ff207611b1b5e0588e278fb147af56ac))
* apply new settings on a Linux reinstall and drop old leases at startup ([d513213](https://github.com/amitray007/headroom/commit/d513213c3310f8c8a2e5f999a6ec3d9d38547f30))
* arm a new spend alert when the owner raises a cap ([ae16b54](https://github.com/amitray007/headroom/commit/ae16b54f6ba1ff1f89e8c35cf82850fb018fd50a))
* ask for a failed Vercel spend report again after an hour and mark a stale total ([8e22c85](https://github.com/amitray007/headroom/commit/8e22c85ded01c435711a812b2b51cb7e7bac67b3))
* **auth:** end a revoked session at once on every route ([dbd54d7](https://github.com/amitray007/headroom/commit/dbd54d79919a61327e873bc654d25310719db753))
* call a session not started only when nothing is used ([c37ee4d](https://github.com/amitray007/headroom/commit/c37ee4de5536199613bbafcabc2c12e9ca327c4e))
* **ci:** keep get-task-allow out of Mac release builds ([1ab9084](https://github.com/amitray007/headroom/commit/1ab908431d48d202d4ac321bdb0f9d41520e5c3f))
* **claude:** show Mac users how to copy the sign-in for import ([0a68d6a](https://github.com/amitray007/headroom/commit/0a68d6a451c5b1bf2f5aba01a6e43e8fbfaf6ec8))
* **claude:** show Mac users how to copy the sign-in for import ([f9f0910](https://github.com/amitray007/headroom/commit/f9f0910fd337fbcfea476d85cbccb5dfb1b59f2e))
* **codex:** re-read the plan on every refresh ([ce449c1](https://github.com/amitray007/headroom/commit/ce449c18ac6bf2152ce5cf4f2778cda6ce63940c))
* compare only limits of the same scope for an early reset ([e2cc559](https://github.com/amitray007/headroom/commit/e2cc5595c77e6946ad968d69ebf7db641143234a))
* compare today with the usual day only over hours that have readings ([1dd26a8](https://github.com/amitray007/headroom/commit/1dd26a89223218688716711f162b9011552d61ac))
* **connectors:** re-read the Grok and Antigravity plan on every refresh ([03597af](https://github.com/amitray007/headroom/commit/03597af92f8b43081242d3ffb8106797eacc4bd2))
* **connectors:** show a changed plan on the next refresh for Codex, Grok and Antigravity ([95b30f7](https://github.com/amitray007/headroom/commit/95b30f7f395cf4f825f60e44061629662cd68dc4))
* correct stale numbers, lost sign-ins, missed alerts and unsafe resets ([778d161](https://github.com/amitray007/headroom/commit/778d161e19792f022188c4f3c619105dedd11927))
* count usage spend only while its period is current ([36cb660](https://github.com/amitray007/headroom/commit/36cb660b0fa49878494321100d47d5e9e8e351a3))
* date monthly cycles by calendar month and list every reset in Up Next ([9e2f3e2](https://github.com/amitray007/headroom/commit/9e2f3e2cbfbee57403569545cea0e133e9161efe))
* **deploy:** import into and back up the volumes the deployment really uses ([42158fb](https://github.com/amitray007/headroom/commit/42158fb175ffa7fe591087d057d0b61183c94267))
* drop expired banked resets from the counts and lists ([9a10e2b](https://github.com/amitray007/headroom/commit/9a10e2bac5becb124fcd669abe89749e42156ee1))
* fail a refresh when the provider reply has no usage in it ([748e287](https://github.com/amitray007/headroom/commit/748e2879f5f79a118b2c751d017642ffe545bfbf))
* follow a Telegram group that became a supergroup ([3d52a6f](https://github.com/amitray007/headroom/commit/3d52a6fe4b0254748224bf8bc7eb789da62c416b))
* force-stop a sign-in CLI that ignores the stop signal ([a3bba16](https://github.com/amitray007/headroom/commit/a3bba16a2237054bc290744a32bd2cb9f590ef55))
* index snapshots by sync run so deletes stay fast ([8c7ed83](https://github.com/amitray007/headroom/commit/8c7ed8338232c241ab469a1aaccb87389d7ba1a2))
* keep a working sign-in when new credentials are refused ([a9c63b5](https://github.com/amitray007/headroom/commit/a9c63b56792865a9db1668229ddb2207f71de7eb))
* keep accounts with out-of-date figures out of the recommendation ([e7fdd8b](https://github.com/amitray007/headroom/commit/e7fdd8b074bc4da42eaf293df2e74e2672c0de12))
* keep an account paused when a collection finishes ([731b992](https://github.com/amitray007/headroom/commit/731b992647293a1a24c07f19e1413891ce5a98ca))
* keep Claude and Copilot readings through null and odd optional fields ([6814160](https://github.com/amitray007/headroom/commit/6814160590f8e1676a7b366584ed113ae90b3a17))
* keep Claude readings through nulls, odd items, other currencies and a bare 403 ([57b1d00](https://github.com/amitray007/headroom/commit/57b1d007bfe8f830ffe00868c97ce98a4819bb38))
* keep Cursor's own on-demand and summary spend apart from team figures ([6fdee9e](https://github.com/amitray007/headroom/commit/6fdee9ee9e36c29d89c8f41b81d2a4b1978ded0c))
* keep non-dollar extra usage out of dollar figures and notices ([a406f55](https://github.com/amitray007/headroom/commit/a406f558e3330451dcffb5813d3ca14e7630d32e))
* keep only the lasting XDG folders in the login service ([af844fb](https://github.com/amitray007/headroom/commit/af844fb59e284956ef020a8c33ba7d882755816c))
* keep the cap notice for Claude extra usage in another currency ([2a94ced](https://github.com/amitray007/headroom/commit/2a94ced4172c26c9f14233905b2820749b3cb150))
* keep use-before-expiry and 5-hour auto-reset rules able to fire ([5cd1ead](https://github.com/amitray007/headroom/commit/5cd1eadf6f9cdcb0d428f8a6f301c8b96f50290e))
* leave the retry wait empty when a provider gives none ([fb30d88](https://github.com/amitray007/headroom/commit/fb30d884dd59d171072f54f513de86e6904ab54f))
* let cancel pass while a sign-in is being checked ([cbe4958](https://github.com/amitray007/headroom/commit/cbe4958427f417592aa35e9110f85744e804e42a))
* let Reconnect replace an account's API key ([816f56d](https://github.com/amitray007/headroom/commit/816f56defa3083a620a12e7a6b3a1a104d6589a0))
* **mac:** close setup reliably, unblur Settings titles, one dashboard button ([2626516](https://github.com/amitray007/headroom/commit/2626516e39e5c545a3eaeca9a48bb31734f6d1f3))
* **mac:** close setup reliably, unblur Settings titles, one dashboard button ([9fb5498](https://github.com/amitray007/headroom/commit/9fb549821c4baec2d8faf4a60d60982afd7a4aab))
* **mac:** dark popover, visible pairing code, clearer Sources and Share window ([af62cd7](https://github.com/amitray007/headroom/commit/af62cd7d400f90008058f03360a52dc1303ef3b9))
* **mac:** friction found on a fresh Mac install ([b6f1fd3](https://github.com/amitray007/headroom/commit/b6f1fd36f479716909d8c0ba872fb0fe816630a3))
* **mac:** keep source tokens in a file so updates stop asking for the login password ([e0ac698](https://github.com/amitray007/headroom/commit/e0ac698b619a601a08fad2378edc96364ba51699))
* **mac:** stop the login password prompt after every update ([70e1fbb](https://github.com/amitray007/headroom/commit/70e1fbbc8b3410b61500a5c77f18aef6a4955103))
* mark model limits and Grok shares as parts and name each window ([ab6d449](https://github.com/amitray007/headroom/commit/ab6d44988dc157ec212a61b1b094b6d27790f042))
* merge a top-up only within one workspace and state the 5-hour skip limit ([85666c1](https://github.com/amitray007/headroom/commit/85666c119573f5f41d14bf68198340f82b4bcc4e))
* query Vercel's billed spend report twice a day over 30 days ([540f1f4](https://github.com/amitray007/headroom/commit/540f1f46b8404565841e0eb361c61bde87ee32b2))
* rank the tightest Mac slot by the earliest run-out, then least room ([d6ec598](https://github.com/amitray007/headroom/commit/d6ec598ca1b35760a3d5cd55e84c167d1d5e2c7f))
* read a decimal comma in Wallet amounts and refuse unclear ones ([65bbf47](https://github.com/amitray007/headroom/commit/65bbf47785863a3838097527694334bcd182c644))
* read the Copilot Free chat and completions counts ([2790089](https://github.com/amitray007/headroom/commit/2790089de014e82be6dcdf10df2cb7ebff7930dd))
* read the outcome code of a Codex reset consume ([6bde4a0](https://github.com/amitray007/headroom/commit/6bde4a0c5306ecbd9840ae576b2a726d52515bf3))
* read the Wallet again while the dashboard is open and when it is shown ([dd6a309](https://github.com/amitray007/headroom/commit/dd6a309328a71adde6d78d3ab57b0e4a8cf86e01))
* refuse a master key that does not match the database ([98e3d14](https://github.com/amitray007/headroom/commit/98e3d14e12219e3758844faf16d8d7da3309ec9f))
* refuse another account's file before a refresh spends its token ([733089d](https://github.com/amitray007/headroom/commit/733089d93fb57dffc72d89697cfbd873582fef1d))
* regenerate the Mac contract and fixtures for the feed changes ([78daa43](https://github.com/amitray007/headroom/commit/78daa436aa74f5c584a0b1b008a85504004a691b))
* register no history window for an unused limit whose end slides ([b6a7721](https://github.com/amitray007/headroom/commit/b6a7721917fa5ae3cafdbff53e0926af99c84a3f))
* report the Gemini window as unknown when a model has no fraction ([d7eb721](https://github.com/amitray007/headroom/commit/d7eb721d07bbc4a98415b164453b2e752afedecf))
* resend current alerts after a notification channel is repaired ([2691720](https://github.com/amitray007/headroom/commit/2691720b7d181cc888035e8a07d9774b34a85fdc))
* save only the changed settings so an old tab cannot undo others ([53b9b16](https://github.com/amitray007/headroom/commit/53b9b16b780ec178d193778cfaa3c50cb316c282))
* **scheduler:** recalibrate when a run finishes, and hide near-floor pills ([88d48e4](https://github.com/amitray007/headroom/commit/88d48e40e6df3c8e7ed84ae351d30f2c64354334))
* **server:** disconnect at once instead of waiting for a refresh ([600246a](https://github.com/amitray007/headroom/commit/600246aeb562d55afb34a9768c975c2267d41d07))
* **server:** disconnect at once instead of waiting for a refresh ([f6b9587](https://github.com/amitray007/headroom/commit/f6b9587044217fbf40c173db91c39ba48109e3fe))
* **server:** give the login service a path that survives an upgrade ([492450c](https://github.com/amitray007/headroom/commit/492450cf5a1a56c6de27e789ce8f7677c2b7c5d2))
* **server:** keep the owner's settings in the login service ([507ebdb](https://github.com/amitray007/headroom/commit/507ebdbbc04fc25a666bee5903b794b4ad2a5294))
* **server:** lock the data folder and keep the saved port after a clash ([bdd9911](https://github.com/amitray007/headroom/commit/bdd99114f0f52cc322ef7bddf1c5c277e88a0b49))
* **server:** replace an empty secret file instead of using it ([c049ae6](https://github.com/amitray007/headroom/commit/c049ae681abdbe0dce4de13b151c2cec33f3dfbb))
* **site:** draw the landing page skeleton from the phone layout ([a358325](https://github.com/amitray007/headroom/commit/a3583250130c58756bfa81ab980862fab52300a6))
* treat a limit whose reset passed as unknown until the next reading ([71d1c7d](https://github.com/amitray007/headroom/commit/71d1c7dbd1b4e2d57646509edea508fdaace59b3))
* treat a window seen only in part as a fragment ([e3c846e](https://github.com/amitray007/headroom/commit/e3c846e9308f638b4500ff208bc075e83634299a))
* **view-model:** name the expiring Claude credits and never show a raw metric key ([63d18f6](https://github.com/amitray007/headroom/commit/63d18f62ef5ab8114c86606bb48a0b0be59e6191))
* **web:** always need the full hold before a reset, with Reduce Motion too ([5e1880d](https://github.com/amitray007/headroom/commit/5e1880d3844c5d186fe4d8f8c590ffb9a26e7767))
* **web:** ask for a new sign-in when a passkey needs one, and name the right address at a wrong one ([619c492](https://github.com/amitray007/headroom/commit/619c4928b57aa466b9277a1d3dbc76859a8b8364))
* **web:** draw one picture in Plan Changes when no change is needed ([161ff26](https://github.com/amitray007/headroom/commit/161ff26f2c6778e323641facc79c428e5e791a24))
* **web:** hide Cancel while a sign-in is being checked ([107115a](https://github.com/amitray007/headroom/commit/107115a0a8b35ee4458c00714b9c6519e0b56707))
* **web:** keep a dialog open when a press starts inside it ([532365d](https://github.com/amitray007/headroom/commit/532365d033570159215a3ded98cfd4135ebf8869))
* **web:** keep a saved auto-reset choice after a failed refresh, and offer 1 or 3 hours for 5-hour windows ([4ac2d38](https://github.com/amitray007/headroom/commit/4ac2d38ae130910a141ff9ce1f213b84a9148910))
* **web:** keep settings rows clear of the tab fade and share the back link ([1f0e53e](https://github.com/amitray007/headroom/commit/1f0e53e9dfd7fdf7b6f125e092261da1aac70a98))
* **web:** keep the account status clear of the bars in Compare ([2eba824](https://github.com/amitray007/headroom/commit/2eba824936b8dc24e5b7ea2c16935f869ba905c2))
* **web:** make the reset button ready again when newer data arrives ([4d9cfbb](https://github.com/amitray007/headroom/commit/4d9cfbb5c3cdf2327d1e9e7fa50e5bdd6a4ac31f))
* **web:** open Feedback first time and keep Rename while an account waits ([45c6877](https://github.com/amitray007/headroom/commit/45c68779f4b59e3140ed9920381ddfd54cdef43f))
* **web:** read a decimal comma in large amounts and never hold a save behind a read ([5d72d2e](https://github.com/amitray007/headroom/commit/5d72d2e8a967b8f60320ca2727181d96be273e80))
* **web:** show hourly use in the hour it happened ([93bf5bd](https://github.com/amitray007/headroom/commit/93bf5bd166e895479e0baaa0523dc733f69bcfe4))
* **web:** show something useful in Analytics cards with nothing to report ([217eadc](https://github.com/amitray007/headroom/commit/217eadc65742898d0b566b100e238b45d32fff87))
* **web:** show the hold progress with Reduce Motion ([9a28959](https://github.com/amitray007/headroom/commit/9a2895966af4fa7a57ea9a8a2eaad984d15eef02))
* **web:** sign out other browsers when the password changes ([60fd6fb](https://github.com/amitray007/headroom/commit/60fd6fb44d51228b3fc2d7f2e2dca22291cfb5c7))
* **web:** tidy padding, alignment and touch targets on phones ([4f52735](https://github.com/amitray007/headroom/commit/4f52735c420e2aafe79e6587b47f7300e4951b24))

## [0.1.20](https://github.com/amitray007/headroom/compare/v0.1.19...v0.1.20) (2026-12-11)


### Features

* name each Claude reset grant by the limit it clears ([7168f73](https://github.com/amitray007/headroom/commit/7168f73a4454a4ed4d7b4ff1c112a93c0f5b160f))
* name each Claude reset grant by the limit it clears ([5812b7c](https://github.com/amitray007/headroom/commit/5812b7cd85a91efd470872d95f503b78d75bf8b5))


### Bug Fixes

* accept the Claude Code 2.1.332 sign-in URL ([b96dd31](https://github.com/amitray007/headroom/commit/b96dd3137f16cfc5f7ccadc97a1a0d494d24f7cf))
* accept the Claude Code 2.1.332 sign-in URL ([edf987d](https://github.com/amitray007/headroom/commit/edf987de41d361b632f28d1724052aba03d6801b))
* honor a provider's rate-limit wait on manual refresh ([1441706](https://github.com/amitray007/headroom/commit/144170609296bd23f4920f028cf517bc87773a1f))
* stop Refresh from restarting a provider's rate-limit wait ([610a6b3](https://github.com/amitray007/headroom/commit/610a6b338fc49a98506ff93b86aa26d6e9ece46d))

## [0.1.19](https://github.com/amitray007/headroom/compare/v0.1.18...v0.1.19) (2026-11-28)


### Features

* anonymous usage stats and an update notice ([1795c43](https://github.com/amitray007/headroom/commit/1795c43de51641757029708a547c937554a5b8c0))
* anonymous usage stats, feedback and an update notice ([790c656](https://github.com/amitray007/headroom/commit/790c656b8ec55a4c8143188a26f58ef7e32b00fb))
* report automation, delivery, errors and update clicks; count installs and site visits ([25fd570](https://github.com/amitray007/headroom/commit/25fd5702092eb7e67cab9427019b096a56492b63))
* report sign-in, refresh and feature use; add Send Feedback ([1dff02e](https://github.com/amitray007/headroom/commit/1dff02e5888a60db5910b741948d14cdfa1ddf07))
* richer usage stats, error tracking and one install ID ([928802a](https://github.com/amitray007/headroom/commit/928802aeac8997553913b6bb52f301e09b7b35ea))
* richer usage stats, error tracking and one install ID ([0845685](https://github.com/amitray007/headroom/commit/0845685b59c80a3d3d625fa370b55b666bf6a9e5))
* send usage stats through a proxy domain as flat PostHog events ([3d0eab6](https://github.com/amitray007/headroom/commit/3d0eab62c89b530548273d6a4a6b9a2ab33aa2fe))
* set the PostHog project key; development sends no usage stats ([fb19dd4](https://github.com/amitray007/headroom/commit/fb19dd40b97a91fac337dfd99b1535745eac9d2c))
* show a dot on the avatar when an update is available ([fb89978](https://github.com/amitray007/headroom/commit/fb8997850ca1fc164842c3a877e13cc228e4ea10))


### Bug Fixes

* address review findings for usage stats ([00b9b91](https://github.com/amitray007/headroom/commit/00b9b915f9648933f68590dad10de5680a900223))
* answer unknown API paths with a JSON 404 ([7561c19](https://github.com/amitray007/headroom/commit/7561c19f7aea26ef66b13db21a1b4ee6ec80ab04))
* answer unknown API paths with a JSON 404 ([f82e885](https://github.com/amitray007/headroom/commit/f82e885dd3a7b10563504176b63f495530a8a367))
* **deps:** update bun.lock for hono 4.13.16 ([a64b5d1](https://github.com/amitray007/headroom/commit/a64b5d1f539eac2d4d662b3115f35b04b6009a59))
* keep message lines, user folders and root-owned data dirs out of usage stats ([1255c56](https://github.com/amitray007/headroom/commit/1255c564a143f933665314b070929e96ab055b8c))
* keep the connect button busy until the CLI accepts the code ([e381331](https://github.com/amitray007/headroom/commit/e381331b7e647000722331d48f9ab4490608a052))
* keep the connect button busy until the CLI accepts the code ([03617b0](https://github.com/amitray007/headroom/commit/03617b0bc432d2852bc02346ee3cb0f2f4c57347))
* match the GitHub host exactly in a test and drop comments that restate code ([2166974](https://github.com/amitray007/headroom/commit/2166974facd6b647aecf6664a0f9f563821da4c8))
* move Share Usage Stats to the Privacy tab ([1826dc8](https://github.com/amitray007/headroom/commit/1826dc8ada8de27a671de4b69f5eb1bd3cd125c6))
* redesign the feedback form as a composer card ([52cc724](https://github.com/amitray007/headroom/commit/52cc724668a5f5447c66d855284c60805b4c5f7a))
* send usage stats through hd.headroom.theblank.club ([f95442b](https://github.com/amitray007/headroom/commit/f95442b3e7d5e63c2b1b58f10fb4328b16e3946e))
* show Claude's renamed Ultra plan instead of a stale Max ([34da4f8](https://github.com/amitray007/headroom/commit/34da4f86bcb1bb8bd1b81b12dadf977986bcd31b))
* show Claude's renamed Ultra plan instead of a stale Max ([5505e78](https://github.com/amitray007/headroom/commit/5505e78ad036e3e672a4fbd3347b1c0c32fbc64c))
* stop re-announcing Codex banked resets after a failed detail call ([53c6ea6](https://github.com/amitray007/headroom/commit/53c6ea656cde4f34444cb34027e2e0e0dccba189))
* stop re-announcing Codex banked resets after a failed detail call ([b9397e1](https://github.com/amitray007/headroom/commit/b9397e182a269827837a632c455c0a4ec47c8237))

## [0.1.18](https://github.com/amitray007/headroom/compare/v0.1.17...v0.1.18) (2026-11-07)


### Features

* add a read-only MCP server for AI agents ([b5bf110](https://github.com/amitray007/headroom/commit/b5bf1101336161e1c9903e114afb00236920d35d))
* add an Agents settings tab that sets up MCP clients ([4712d50](https://github.com/amitray007/headroom/commit/4712d501870a79c8da27ba5936cb55c8ce0cfde7))
* let AI agents read Headroom limits over a read-only MCP server ([83fb355](https://github.com/amitray007/headroom/commit/83fb355ba810184d077edbb79c46e232b4dbd51e))
* list agent tokens in the Agents tab with Revoke ([59e9bf6](https://github.com/amitray007/headroom/commit/59e9bf6b24734decc57d715b23c5aad872c965bb))
* **macos:** move the notification dot to the menu bar icon's corner ([ca84113](https://github.com/amitray007/headroom/commit/ca8411317fb4bc401261d423b542fa67c17e85d8))
* set up Claude Code, Codex or Cursor from a new Agents settings tab ([ac67715](https://github.com/amitray007/headroom/commit/ac6771532f30bebe10218e54a6eff53d2392d4b6))
* show the MCP address when a device token is created ([473cd2b](https://github.com/amitray007/headroom/commit/473cd2bde35b14cad2b8dcb9350956d9735004ac))


### Bug Fixes

* address the MCP review findings ([4c74590](https://github.com/amitray007/headroom/commit/4c745902ad8bd8d6af359fa0151be951bc4e965b))
* **ci:** pass the release deploy key to the cask and formula jobs ([60be38b](https://github.com/amitray007/headroom/commit/60be38b75adae3940d2ae60a6a9fff53236e46f1))
* **ci:** pass the release deploy key to the cask and formula jobs ([bd13e17](https://github.com/amitray007/headroom/commit/bd13e176fda17194afc75ddddfdaae9750e719d1))
* keep the menu bar dot off the readings it sat on ([dc07e8f](https://github.com/amitray007/headroom/commit/dc07e8fc4311b6ff73bdf352b93edb225f126d29))

## [0.1.17](https://github.com/amitray007/headroom/compare/v0.1.16...v0.1.17) (2026-11-06)


### Bug Fixes

* lead the Mac app with Claude's all-models weekly, as the dashboard does ([b9e9de5](https://github.com/amitray007/headroom/commit/b9e9de5d19d71f605897c4f09fc6f0bfeff8d13e))
* mark Claude model weeklies as parts of the all-models weekly ([1538545](https://github.com/amitray007/headroom/commit/153854596b83de6ca5bf77d3f9a255129b7b4053))

## [0.1.16](https://github.com/amitray007/headroom/compare/v0.1.15...v0.1.16) (2026-11-04)


### Bug Fixes

* pipe paginated releases to jq in the Mac release script ([5b7fe6c](https://github.com/amitray007/headroom/commit/5b7fe6cc01a9bdde6911b01d2ea124d796d92aab))
* unblock the Mac release by piping paginated releases to jq ([a8b1798](https://github.com/amitray007/headroom/commit/a8b1798380a0bb3f4799d7a72e30805a8e535b86))

## [0.1.15](https://github.com/amitray007/headroom/compare/v0.1.14...v0.1.15) (2026-11-03)


### Features

* add Mac core package and app skeleton ([5b518e3](https://github.com/amitray007/headroom/commit/5b518e3c75494866f26e64e1636252243023ebbe))
* add Mac desktop widgets and notification banners ([7558e57](https://github.com/amitray007/headroom/commit/7558e57f38b757f507c99e53db89f8d9b040dc75))
* add Mac menu bar mark styles ([46ae266](https://github.com/amitray007/headroom/commit/46ae2665f96f4316342bbb7a76486a7e9aaad739))
* add Mac release pipeline and Homebrew cask ([20f65af](https://github.com/amitray007/headroom/commit/20f65afc073531a85ed98902de37ced1f1903fb7))
* add native Mac popover and Settings ([020a004](https://github.com/amitray007/headroom/commit/020a00473bb7a63e1b100ecfe68b9b443109589c))
* add Privacy Mode, Demo Mode, a source selector and motion to the Mac app ([c346a74](https://github.com/amitray007/headroom/commit/c346a7499ff00f4f5ac7b08a372c1cbfa2b35b07))
* add read-only app tokens and device management ([4ed5dea](https://github.com/amitray007/headroom/commit/4ed5deabf7ae75a33b86b4e250cd472ae5ddd22f))
* add read-only Mac app feed and generated API contract ([9707c79](https://github.com/amitray007/headroom/commit/9707c79fccc5f3dff5cb2e21adfa5ca714fd42ff))
* add the device pairing contract for Headroom for Mac ([f848782](https://github.com/amitray007/headroom/commit/f848782b8550dda3c8f7644e9c3a63b3c6f5b8dc))
* add the Mac app feed and its generated API contract ([653af79](https://github.com/amitray007/headroom/commit/653af79cc0ac851492964666d5408e23902d0584))
* choose widget accounts and limits in the Mac app's Settings ([b8703a6](https://github.com/amitray007/headroom/commit/b8703a6b7133d1acc4ce61072102e85cfb89e43f))
* count the Mac's last check live and make its cadence a setting ([90c95bc](https://github.com/amitray007/headroom/commit/90c95bc950c9ad712d7c2961183a632f003cf899))
* cut the Mac account list through a row to show there is more ([b409650](https://github.com/amitray007/headroom/commit/b409650571d9b9ae65c41330daaeae6c6916e772))
* draw the Mac widgets as the round 10 Ledger ([5047575](https://github.com/amitray007/headroom/commit/504757546dc8e5ab65732ef16fa6dc3426d06606))
* give Mac notification permission its own card ([9db357b](https://github.com/amitray007/headroom/commit/9db357b564d3303ebce13077d945268316d61ca6))
* give Mac Settings an About pane and move refresh rows to Sources ([d12a377](https://github.com/amitray007/headroom/commit/d12a377bfcbd5d160015c2a24af46a7ca2887417))
* install the Mac app as the only registered copy ([aaa4d79](https://github.com/amitray007/headroom/commit/aaa4d7996540e6b856cfd4ce0ccf2726f46cbd49))
* let a Mac token change Refresh Every ([897805b](https://github.com/amitray007/headroom/commit/897805b8de96efd0fd8849113ee40faf58df41f2))
* let a Mac token change Refresh Every ([8857e14](https://github.com/amitray007/headroom/commit/8857e14f8018bee246e570ec4ca0b024112f5202))
* let the Mac menu bar show up to three accounts ([079d645](https://github.com/amitray007/headroom/commit/079d645957ca3f09c007aab760e8bf8b52a0d42c))
* **mac:** find This Mac's server on its candidate ports ([90eb797](https://github.com/amitray007/headroom/commit/90eb7972fa28a891c0ba67efe870c5233d226d6e))
* match the Mac Menu Bar settings to the round 8b mockup ([183d5e8](https://github.com/amitray007/headroom/commit/183d5e86beace2b914073f42730a9510d145bff8))
* move Mac share to the footer and add a More menu ([27d329c](https://github.com/amitray007/headroom/commit/27d329c148ddddf29900ba5c9cf1d8bcaf944f24))
* move Settings to a sidebar and redo the Devices tab ([b89a5ef](https://github.com/amitray007/headroom/commit/b89a5ef68f93caeebc14176fb38de5d6a041c85a))
* move Settings to a sidebar and redo the Devices tab ([97c8d22](https://github.com/amitray007/headroom/commit/97c8d22f63267ad648e4475d6a196571e5f58d35))
* native server picks a free port, 4323 by default ([3b2ca88](https://github.com/amitray007/headroom/commit/3b2ca886ed76c149492f3ef4be3bb64e6979e392))
* open the Rhythm report on By Account ([23efbb9](https://github.com/amitray007/headroom/commit/23efbb95fc86e897c7d6770995901d603a537397))
* open the Rhythm report on By Account ([f2da57f](https://github.com/amitray007/headroom/commit/f2da57f971e576f3a6ec21fc6200fe3bf16b1f9f))
* pair Headroom for Mac to a server with a code ([90078c6](https://github.com/amitray007/headroom/commit/90078c6182fa294e2f0faea323921f1c91853ffa))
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
* show Analytics as one report at a time behind report tabs ([f531e8a](https://github.com/amitray007/headroom/commit/f531e8a0540de0ef815e019f44781ad610e8f1a1))
* show Analytics as one report at a time behind report tabs ([0290f47](https://github.com/amitray007/headroom/commit/0290f47b15c4194d44c882a7d3f056e6a7890180))
* show Mac limits as room left or share used ([6c63fe0](https://github.com/amitray007/headroom/commit/6c63fe015120ae32c52323313bc4c6273c907cf2))
* show Mac notification permission beside the test banner ([c1a330a](https://github.com/amitray007/headroom/commit/c1a330ac7014a95c5c303fb414c5ca6f8439f85c))
* show the demo accounts in Mac widgets during Demo Mode ([e6a4a49](https://github.com/amitray007/headroom/commit/e6a4a491d691363f026b1c563cdd19f268e23ce9))
* show the Mac popover as one ledger row per account ([49f7e2a](https://github.com/amitray007/headroom/commit/49f7e2aee707ef30dfa1c3818838f52afc3e6eb1))
* start a local Headroom server from the Mac app ([e6b34ca](https://github.com/amitray007/headroom/commit/e6b34ca3d762012724bfb69e5e8434b719e3c261))
* sync notification read state through the server ([d9c8ac7](https://github.com/amitray007/headroom/commit/d9c8ac7806a562bb249ef5c7fb55f074661af5aa))
* sync notification read state through the server ([22d94dc](https://github.com/amitray007/headroom/commit/22d94dcb8dfe373d7e3935f421e2f8c1764592b2))
* tell the Mac app owner about new versions and update through Homebrew ([fd113bb](https://github.com/amitray007/headroom/commit/fd113bb97abe356f683cb0ffb45c69964aa2798f))
* toggle a Mac notice's read state with one click ([41277a8](https://github.com/amitray007/headroom/commit/41277a8e1b5efcaa9f363f7ab1bc762254175891))
* use a banked Codex reset before it expires unused ([5b1b46b](https://github.com/amitray007/headroom/commit/5b1b46b864113e2ca695f4fafcd7983070f16b37))
* use a banked Codex reset before it expires unused ([7b2c2a2](https://github.com/amitray007/headroom/commit/7b2c2a25a24c53d19367a7cc1db4e1378be22e04))


### Bug Fixes

* accept Cursor Business pool limits sent as int64 strings ([a64de41](https://github.com/amitray007/headroom/commit/a64de413f2de31cac438413dc48b71ce3a064d56))
* accept Cursor Business pool limits sent as int64 strings ([244575a](https://github.com/amitray007/headroom/commit/244575afb7898bac74eea5e30dc79b4124533cf5))
* build the Mac fixtures with the notice read set from main ([73a7335](https://github.com/amitray007/headroom/commit/73a7335e96d30455b98267d706d7ebee86989f77))
* call the Mac notices page Notifications ([c18f747](https://github.com/amitray007/headroom/commit/c18f74724702855bd97ec5c211faa82e90ebfc6e))
* choose the token's Access Type under the Devices name field ([172b7db](https://github.com/amitray007/headroom/commit/172b7db551c189dc96afe4bd81c32ccb1bd45676))
* close the Dependabot alerts and drop the charts-fill-in note ([9c677d8](https://github.com/amitray007/headroom/commit/9c677d8d03bb95acd1a954732401732c5d471068))
* **connector-antigravity:** address PR review findings for Gemini quota fallback ([12acfd5](https://github.com/amitray007/headroom/commit/12acfd5c58472e8c304735ae359f63397bbaadca))
* **connector-antigravity:** fall back to fetchAvailableModels for Gemini quota ([adbeaa8](https://github.com/amitray007/headroom/commit/adbeaa8f461254d7cbfa5bdfe48d51596799c954))
* **connector-antigravity:** fall back to fetchAvailableModels for Gemini quota ([aae5c86](https://github.com/amitray007/headroom/commit/aae5c865319c696a89a9fbb6301ace1316d85d41))
* **connector-antigravity:** keep valid buckets when one fraction is out of range ([f942386](https://github.com/amitray007/headroom/commit/f942386e7c660365b6c068cb1f63ec46c966e987))
* **deps:** override zod and fast-uri in the launch video project ([f530a18](https://github.com/amitray007/headroom/commit/f530a18a792dde9ce5fa0697d4b7adac535b1ddf))
* **deps:** update zod to 4.6.7 and undici to 7.30.1 for high advisories ([d8749da](https://github.com/amitray007/headroom/commit/d8749da6a95844ac3b81484760a17ae0a8e97933))
* drop the charts-fill-in sentence from the Analytics note ([94a3889](https://github.com/amitray007/headroom/commit/94a3889ad01bb87440fa5ef61488b7c1c3e9cc16))
* emit Refresh Every as an enum in the app contract ([013ed10](https://github.com/amitray007/headroom/commit/013ed1004e334d4372e1ba9b7e0aaff9a5f8cba4))
* fit the Ledger widgets to real accounts ([ebbb2af](https://github.com/amitray007/headroom/commit/ebbb2aff61bc88037f1e230b9c0d9f7032cd9e39))
* install the local Mac build in /Applications ([237ea06](https://github.com/amitray007/headroom/commit/237ea065d103ca4a823933cfd3b0b14a4c130cc7))
* keep a decided pairing visible to the dashboard until it expires ([d30970c](https://github.com/amitray007/headroom/commit/d30970c66715084b9142a51c71c43c3adbe0b1ef))
* keep a developer's Headroom settings out of the server the Mac app sets up ([157f91e](https://github.com/amitray007/headroom/commit/157f91ea7b2bfccb7f369566b1b497e6e7929840))
* keep a steadily polled app token from locking itself out ([cf611bb](https://github.com/amitray007/headroom/commit/cf611bb3376378edec5ee6c5703c4cf4df4411c7))
* keep Rhythm account names out of the hour grid ([7d514f6](https://github.com/amitray007/headroom/commit/7d514f6ba44ef110e080183234b861e06fc5d86a))
* keep Rhythm account names out of the hour grid ([71a43fb](https://github.com/amitray007/headroom/commit/71a43fb9f1cf1a5a4d0aa46793b599c18d2ca701))
* label Devices tokens Read Only or Read & Write ([f244b57](https://github.com/amitray007/headroom/commit/f244b5712d7813a652eff195824f4237a5119400))
* lay out the Devices refresh switch as a settings row ([0547669](https://github.com/amitray007/headroom/commit/054766934b4cb18c53bfae100421893d0c648821))
* leave a zero spend cap out of the app feed ([f8aae42](https://github.com/amitray007/headroom/commit/f8aae42b62abc70a0722192e96c449d4645a67f5))
* let other tailnet sites show Headroom's icons ([59d8db7](https://github.com/amitray007/headroom/commit/59d8db72f272e78ee1a75279e3bdc3c02cdeb167))
* let other tailnet sites show Headroom's icons ([6f04afc](https://github.com/amitray007/headroom/commit/6f04afcbacd85006d10de71287060d10d4eaa23f))
* **mac:** ship a Demo Mode feed the app can decode ([433f7ba](https://github.com/amitray007/headroom/commit/433f7baa538acb9e46fb334c59bc15c366569983))
* **mac:** ship a Demo Mode feed the app can decode ([cdb7acf](https://github.com/amitray007/headroom/commit/cdb7acfa9e06058d7b1b8692b59b01d2a0f251ff))
* make Mac widget choices stick and fix the CI type-check timeout ([468c35d](https://github.com/amitray007/headroom/commit/468c35d1dc9f817bb90d7f9a12cbcead93f7396b))
* name the change kind plainly in the Showcase summary ([8052419](https://github.com/amitray007/headroom/commit/8052419fdc3dfc2b9f142015469ed2752e8d131e))
* name the Mac Settings account pane Accounts ([62f78f6](https://github.com/amitray007/headroom/commit/62f78f62f984a6d674f10d3a48a3a71f2d7b4a7a))
* never pair a Cursor individual on-demand cap with team pool spend ([6080a5f](https://github.com/amitray007/headroom/commit/6080a5f21e7ba9d836f2dd272ec0fba25b9269ff))
* offer the Devices refresh scope as a checkbox under the name ([4122e43](https://github.com/amitray007/headroom/commit/4122e4355649708139d4dc11ff831d941d5f6b50))
* open This Mac's pages on localhost and treat a 405 as a server without pairing ([b7a87dd](https://github.com/amitray007/headroom/commit/b7a87dd5f6722e1ab17be3c501233dd3d4388ca2))
* pair Cursor pool spend with the pool limit and reject unsafe int64 strings ([1bbe291](https://github.com/amitray007/headroom/commit/1bbe2916d21ad857c4dea49874bd08a243c0b82a))
* pass the notice read set when building the Mac fixtures ([b6212e1](https://github.com/amitray007/headroom/commit/b6212e1032d705963c73eedc779cf960b411af5b))
* place the Mac Settings traffic lights without a toolbar ([97ab89f](https://github.com/amitray007/headroom/commit/97ab89f70ddaf59eda9114741b6a4b773a242b5e))
* put Settings first in the Mac More menu and drop the ellipsis from Check for Updates ([ed150a2](https://github.com/amitray007/headroom/commit/ed150a23ecc1b8217f97f661b810ab9156018c9f))
* put the token access choice beside the Devices name heading ([1d46b49](https://github.com/amitray007/headroom/commit/1d46b49a8de67a0d7984dbfa0a116bc68ab9519c))
* put the token access choice beside the Devices name heading ([adeee95](https://github.com/amitray007/headroom/commit/adeee95a4d83f10c38af48bd2c0894310f17f825))
* read only pooledUsed when the Cursor on-demand limit is the team pool ([6b26134](https://github.com/amitray007/headroom/commit/6b261349f96da307d25e41f50197341d375b7824))
* retry a banked reset only on a reading taken after the last attempt ([1f68d89](https://github.com/amitray007/headroom/commit/1f68d891ee9b0016c9ee747533779cd8a15f9dfb))
* show the account email for Cursor and Grok connections ([dde646c](https://github.com/amitray007/headroom/commit/dde646c585bb59720422bdbebe87118f0a44d6d6))
* show the account email for Cursor and Grok connections ([6a99263](https://github.com/amitray007/headroom/commit/6a99263599181cd6e5e8482b31969b791e1b39d1))
* trim the room after the last Mac account row ([d18f831](https://github.com/amitray007/headroom/commit/d18f8314c61fcfa69348fcff40bd6ec93b7f2a79))
* warn once per outcome when a banked reset retries before expiry ([22e95dd](https://github.com/amitray007/headroom/commit/22e95dd180fb656e6a190c637869165127aff345))
* wrap long notes in the wallet popovers instead of scrolling ([ef50258](https://github.com/amitray007/headroom/commit/ef502585477dad7d5c9934e17211d193f724c79d))
* wrap long notes in the wallet popovers instead of scrolling ([5b0b633](https://github.com/amitray007/headroom/commit/5b0b633dc9b2b855de1880398fb49c639dab276f))


### Performance Improvements

* build only this Mac's architecture in its own folder for mac:install ([2001336](https://github.com/amitray007/headroom/commit/2001336f8a50da1d9f0d07def80d9df54df5b787))
* cut Mac popover render cost and cap the account list ([708ae1a](https://github.com/amitray007/headroom/commit/708ae1a15215c78f1c2f3b160bb250a5be4f209e))
* keep Mac list scrolling state-free and draw the menu label once ([b0e9727](https://github.com/amitray007/headroom/commit/b0e97279e6f312213268988cd506a0ad302c6b8d))

## [0.1.14](https://github.com/amitray007/headroom/compare/v0.1.13...v0.1.14) (2026-10-22)


### Bug Fixes

* correct Codex reset redemption request ([#36](https://github.com/amitray007/headroom/issues/36)) ([94ffd32](https://github.com/amitray007/headroom/commit/94ffd32b045ab7c9c997c6e59962d32206c71ed7))
* refresh dashboard immediately after resetting limits ([42eea44](https://github.com/amitray007/headroom/commit/42eea441e7e7656bea6f8ace797995b659b8d686))
* refresh dashboard immediately after resetting limits ([0453ce0](https://github.com/amitray007/headroom/commit/0453ce03c01a98035755a5d63d61c2b07248fce2))

## [0.1.13](https://github.com/amitray007/headroom/compare/v0.1.12...v0.1.13) (2026-10-19)


### Features

* show when a Cursor subscription renews ([00090c1](https://github.com/amitray007/headroom/commit/00090c13d3454f1ae365c3756fadf74e250a01b1))


### Bug Fixes

* show each Cursor pool's reset and the subscription renewal date ([8bde4dd](https://github.com/amitray007/headroom/commit/8bde4dd6064084dfbd21b425fce6503f1b9f237a))
* show when each Cursor pool resets instead of "Resets with the cycle" ([433931e](https://github.com/amitray007/headroom/commit/433931e6508ff54957caced850d4c55c1686d2c7))

## [0.1.12](https://github.com/amitray007/headroom/compare/v0.1.11...v0.1.12) (2026-10-19)


### Bug Fixes

* keep the account row reset caption on one line ([13f959c](https://github.com/amitray007/headroom/commit/13f959ce12b2634324edfcc6e16ad852e2415411))
* keep the account row reset caption on one line ([db7a5cf](https://github.com/amitray007/headroom/commit/db7a5cf2efdc57951071a000c23feef46e91b161))
* read Cursor's weekly merged plans and guard against misleading figures ([0d8d962](https://github.com/amitray007/headroom/commit/0d8d9624afbd43bdc947dfccb87c424f43a01dc8))
* read Cursor's weekly merged plans and guard against misleading figures ([54d67c6](https://github.com/amitray007/headroom/commit/54d67c66c195d8b212c00396d3f1a20ce73dc2cd))

## [0.1.11](https://github.com/amitray007/headroom/compare/v0.1.10...v0.1.11) (2026-10-19)


### Features

* show a Cursor team seat's shared pool as its own meter ([4e6a47b](https://github.com/amitray007/headroom/commit/4e6a47bd636a6212408d696f77352e576b1abfe0))


### Bug Fixes

* keep RPC figures over the Cursor usage summary and align the pool headline ([84615ed](https://github.com/amitray007/headroom/commit/84615edb81fa8cca98510522d7846f454893f194))
* read Cursor enterprise and team-pool usage from usage-summary ([3eb09a4](https://github.com/amitray007/headroom/commit/3eb09a4a836af5a0330209a9e5fc98db805123cb))
* read Cursor plan usage from usage-summary for enterprise seats ([0d35a77](https://github.com/amitray007/headroom/commit/0d35a77cca79591d1ed506b3488d9760684b158b))

## [0.1.10](https://github.com/amitray007/headroom/compare/v0.1.9...v0.1.10) (2026-10-18)


### Bug Fixes

* report why a sign-in CLI stopped and find vite-plus shims ([e510d3e](https://github.com/amitray007/headroom/commit/e510d3e33dc3730fdf2aefeea4e78f77128946dc))
* report why a sign-in CLI stopped and find vite-plus shims ([962d7bb](https://github.com/amitray007/headroom/commit/962d7bb323bca53cee58615386c26f4de92a78c2))

## [0.1.9](https://github.com/amitray007/headroom/compare/v0.1.8...v0.1.9) (2026-10-17)


### Bug Fixes

* key Codex connections by member and workspace ([3add4f2](https://github.com/amitray007/headroom/commit/3add4f2518638bd5f55a5981d34a2939dfa15fb8))
* key Codex connections by member and workspace ([3c6ae9e](https://github.com/amitray007/headroom/commit/3c6ae9ef0580448357bf73ac8c3dad247f9d5a7b)), closes [#24](https://github.com/amitray007/headroom/issues/24)
* let Reconnect re-key a Codex connection the startup upgrade skipped ([78fe1e2](https://github.com/amitray007/headroom/commit/78fe1e236ace6c194b11b43a6b8f209f3b276b69))

## [0.1.8](https://github.com/amitray007/headroom/compare/v0.1.7...v0.1.8) (2026-10-16)


### Features

* warn when a weekly limit is on pace to run out early ([41b88e4](https://github.com/amitray007/headroom/commit/41b88e44edc1bd6c762933eeef0edf628e141018))
* warn when a weekly limit is on pace to run out early ([578bff2](https://github.com/amitray007/headroom/commit/578bff2f54d574c93274c856dd7585a452e7c14e))


### Bug Fixes

* **review:** retry Telegram timeouts once and keep reset times across gaps ([f189bd2](https://github.com/amitray007/headroom/commit/f189bd26659989bc69f991e8a14ce3df311c0d6c))
* say the pacing margin in days, not hours ([8401d9d](https://github.com/amitray007/headroom/commit/8401d9de62124762db63d1e316856bc9be3b5a60))
* stop repeated Telegram and webhook notifications ([70c52da](https://github.com/amitray007/headroom/commit/70c52da282ee9db2a62840d107240e94a02f8378))
* stop repeated Telegram and webhook notifications ([e882d31](https://github.com/amitray007/headroom/commit/e882d3152dc77c602fa355a1e17a8dcbb8cb68d8))

## [0.1.7](https://github.com/amitray007/headroom/compare/v0.1.6...v0.1.7) (2026-10-15)


### Bug Fixes

* address review findings on the Analytics history and phone layouts ([8dcba68](https://github.com/amitray007/headroom/commit/8dcba68a029b0265554833209ca2679a6056f7a4))
* **web:** faster Analytics and phone layouts ([624fc8e](https://github.com/amitray007/headroom/commit/624fc8e94edced1b291862ae6c1667549007c4e3))
* **web:** fit the Analytics views and Detailed emails on phones ([9491d98](https://github.com/amitray007/headroom/commit/9491d9850ed85c3ff732464e813654ee8435c6f8))


### Performance Improvements

* show Analytics history at once and read only new readings ([0bec98f](https://github.com/amitray007/headroom/commit/0bec98f862358dccfca7e3096b8f2d97b9e4cd3e))

## [0.1.6](https://github.com/amitray007/headroom/compare/v0.1.5...v0.1.6) (2026-10-14)


### Features

* Analytics view built from stored usage history ([1287fa0](https://github.com/amitray007/headroom/commit/1287fa07ac74e08c28c07f3d0c77ea12c6921d6e))
* **server:** serve usage history at /api/history ([3dfc4b7](https://github.com/amitray007/headroom/commit/3dfc4b7a80e48ca53c9c8e125e09f2ca8134a326))
* **site:** add GitHub and X cards beside the hero ([3fde495](https://github.com/amitray007/headroom/commit/3fde49524797d4e524c14a421796a9e7ae28fee3))
* **site:** count visits with self-hosted Umami ([a312d48](https://github.com/amitray007/headroom/commit/a312d48984501ff69ba325c476ce5c919174922e))
* **site:** hang the hero cards on lanyards with a live star count ([9bf0c5b](https://github.com/amitray007/headroom/commit/9bf0c5b078bd8ecc67b63f0a18784c59c63e5d14))
* **site:** link the X profile in the top nav ([1542722](https://github.com/amitray007/headroom/commit/154272217a6dacb8f5eedfcf6c6cd194d0c51cc7))
* **web:** add the Analytics view ([e864772](https://github.com/amitray007/headroom/commit/e864772bedcaa7a7baa26d9dfe76864e945de9eb))
* **web:** build Analytics from stored history ([2fcf05c](https://github.com/amitray007/headroom/commit/2fcf05c24505e9a40475725fa340a428578ee9ed))
* **web:** group the view switcher and centre it in the top bar ([3944b95](https://github.com/amitray007/headroom/commit/3944b9551541f2fed5ac34346f2070bbf30d13f1))


### Bug Fixes

* second review round on Analytics history ([04a916e](https://github.com/amitray007/headroom/commit/04a916e2a07263b095db7a7848468774be1529f5))
* **site:** let clicks on the badge buttons reach their links ([c9fc539](https://github.com/amitray007/headroom/commit/c9fc539ed901aef47a78c50ed07e03e09971e67d))
* **site:** open the GitHub and X links in a new tab ([81bca7f](https://github.com/amitray007/headroom/commit/81bca7f39dee644f4c988d383b5c2ef4b2d08e7a))
* tell a moved reset day from an early reset, and keep the cache marker fast ([b796954](https://github.com/amitray007/headroom/commit/b796954109e5ed54dbb939f33211bb4a8f5dec6c))
* **web:** correct Analytics on real history edge cases ([ff5a64d](https://github.com/amitray007/headroom/commit/ff5a64d33d7bb7f20d2a74da3e9c5075cd72b841))


### Performance Improvements

* **server:** read history in one scan, cache it and bucket by local hour ([6ca5a6b](https://github.com/amitray007/headroom/commit/6ca5a6b791a4ab3acdfc66128faacfa6f0118994))

## [0.1.5](https://github.com/amitray007/headroom/compare/v0.1.4...v0.1.5) (2026-10-10)


### Features

* **image:** install the current sign-in CLIs and smoke-test each sign-in ([7999738](https://github.com/amitray007/headroom/commit/79997388819096c26185c7648cb68972863f69a1))
* ship third-party license notices with every release ([0727232](https://github.com/amitray007/headroom/commit/0727232e3a6867fdf9af660a840998195463fb25))
* **site:** add a link preview image ([89055ee](https://github.com/amitray007/headroom/commit/89055eec3c82efd04d03fd438e099b6490ec3a81))


### Bug Fixes

* **deps:** take the latest patch and minor releases ([f6c4663](https://github.com/amitray007/headroom/commit/f6c466380e387684555d78ea546630ac0b278349))
* **release:** publish to npm and PyPI from the release workflow ([45e0372](https://github.com/amitray007/headroom/commit/45e0372d5f173291c2407a295e1f4ae8015f873f))

## [0.1.4](https://github.com/amitray007/headroom/compare/v0.1.3...v0.1.4) (2026-10-09)


### Features

* **media:** add the launch video project, its square cut, stills and README loop ([f05e3ec](https://github.com/amitray007/headroom/commit/f05e3ec0a455a15a3732adb6c922c08b3f8f492e))
* **media:** pin the square cut's captions to the bottom and add a clean square ([d86afe2](https://github.com/amitray007/headroom/commit/d86afe25ae6a2bfb0bc0206e664a0fa7ff3a74e9))


### Bug Fixes

* resolve the three CodeQL findings ([ba33148](https://github.com/amitray007/headroom/commit/ba331484f3f307b09cfac43e12ffdbf9a4fc60ad))

## [0.1.3](https://github.com/amitray007/headroom/compare/v0.1.2...v0.1.3) (2026-10-09)


### Features

* **packaging:** show the repository README and details on npm and PyPI ([45be16c](https://github.com/amitray007/headroom/commit/45be16cadd3764efb988caa9af8a090b34fb91ef))


### Bug Fixes

* **release:** trust packages.yml as the PyPI publisher ([63a4704](https://github.com/amitray007/headroom/commit/63a47045780341afe3cb789bedc02f837612e716))

## [0.1.2](https://github.com/amitray007/headroom/compare/v0.1.1...v0.1.2) (2026-10-09)


### Features

* **core:** per-user default paths, listen host and CLI binary overrides ([c906b28](https://github.com/amitray007/headroom/commit/c906b284b6ebdf47667242caad89be5c68b6e69c))
* **packaging:** publish headroomhq to npm and PyPI from the release binaries ([74ff594](https://github.com/amitray007/headroom/commit/74ff594e6e2fcf0fed3bb62ec895f2bcff92d9b8))
* report which sign-in methods the host can run ([c5020c0](https://github.com/amitray007/headroom/commit/c5020c04f8c39ca81a2c6eec237cc4d61360c575))
* **server:** add headroom update ([d7d17b0](https://github.com/amitray007/headroom/commit/d7d17b0e6e9091692d0befffb5d23cb3833399fc))
* **server:** add start flags, paths and login-service commands to the CLI ([951ae6a](https://github.com/amitray007/headroom/commit/951ae6a82ad2a4afda7024ac8ae38451b8d6618d))
* **server:** serve the web UI from inside the binary ([cd85f39](https://github.com/amitray007/headroom/commit/cd85f399b0d6d27e707181c8c6213ab7ce53af4a))
* **site:** add a one-line installer served at /install ([ca6ae98](https://github.com/amitray007/headroom/commit/ca6ae984f1cd0171654bbb6e8aaf26dd9f3e0e14))
* **site:** add an install chooser with every install channel ([f5a39b2](https://github.com/amitray007/headroom/commit/f5a39b240d57f3520ef54191ec8acdd85240fc25))
* **site:** play the launch film from the hero ([ca5d888](https://github.com/amitray007/headroom/commit/ca5d888586472f695feee7c8149784d6e322f758))


### Bug Fixes

* **site:** hide the demo's scrollbar inside the landing page ([de2ebef](https://github.com/amitray007/headroom/commit/de2ebefa2f5c63b6e659c45094c8e2b5e9ce7598))
* **site:** set the embed attribute without the dataset index signature ([f80bbbf](https://github.com/amitray007/headroom/commit/f80bbbf847422f095839a8b47e69342a1bed89b3))

## [0.1.1](https://github.com/amitray007/headroom/compare/v0.1.0...v0.1.1) (2026-10-09)


### Features

* static demo site with synthetic data and no sign-in ([45a64ec](https://github.com/amitray007/headroom/commit/45a64ec317a7745496bad2559ba1990cd6440b48))


### Bug Fixes

* **demo:** explain every refused change on the demo site ([6eebc7e](https://github.com/amitray007/headroom/commit/6eebc7e2dd97e4956ed734c872828e63a3c01edd))
* **demo:** serve the demo at /demo/ instead of /demo/index.html ([88dbde5](https://github.com/amitray007/headroom/commit/88dbde5b5bc9f9c4392ea69e044b08d40515b13a))

## 0.1.0 (2026-10-08)


### Features

* versioned releases and multi-arch Docker images on GHCR ([6d3c0f7](https://github.com/amitray007/headroom/commit/6d3c0f756f8ff6de7d197960cc22c0bdf22e710f))
