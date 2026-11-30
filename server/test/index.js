/**
 * Test entrypoint for `node --test server/test/`.
 *
 * The Node build on this host (v22.22.1) does not expand a directory
 * argument into test files — it tries to load the directory itself as a
 * module. Resolving the directory to this file makes the command work:
 * importing each suite registers its tests in this process, so the whole
 * suite runs. On a Node where directory arguments DO expand, this file is
 * ignored (it matches no test-file pattern) and the suites run as usual.
 */
import "./api.test.mjs";
import "./auth.test.mjs";
import "./http.test.mjs";
import "./preview.test.mjs";
import "./sse.test.mjs";
import "./relay.test.mjs";
