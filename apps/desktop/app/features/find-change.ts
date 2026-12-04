// Find / Change lives in app/windows/windows/find-change/window.ts. This lazy
// module (ensureFindChangeModule) is only its installer: the window installs
// when the module loads, exactly when the classic file used to run.

import { installFindChangeWindow } from "../windows/windows/find-change/window.ts";

installFindChangeWindow();
