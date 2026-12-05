import { z } from "zod";

// First import of the app (main.tsx). Zod probes `new Function` to compile
// fast parsers; under the Content-Security-Policy (nginx.security-headers.conf)
// that probe is reported as a violation even though zod catches it. Parsing
// without the compiled path is as correct and fast enough for a form.
z.config({ jitless: true });
