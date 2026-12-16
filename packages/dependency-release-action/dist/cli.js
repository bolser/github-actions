import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// packages/dependency-release-action/src/cli.ts
import { parseArgs } from "node:util";

// packages/dependency-release-action/src/read-inputs.ts
var readInputs = ({ get }) => {
  const required = (name) => {
    const value = get(name).trim();
    if (!value) throw new Error(`${name} is required.`);
    return value;
  };
  const optional = (name, fallback) => get(name).trim() || fallback;
  const repo = required("repo");
  const [owner, repoName, ...rest] = repo.split("/");
  if (!owner || !repoName || rest.length > 0) {
    throw new Error("repo must be owner/name.");
  }
  return {
    token: required("github-token"),
    slackWebhookUrl: required("slack-webhook-url"),
    owner,
    repoName,
    config: {
      repo,
      runUrl: required("run-url"),
      mainBranch: optional("main-branch", "main"),
      developWorkflow: optional("develop-workflow", "deploy-develop.yml"),
      stagingWorkflow: optional("staging-workflow", "deploy-staging.yml"),
      productionWorkflow: optional("production-workflow", "deploy-prod.yml"),
      smokeCheckPath: optional("smoke-check-file", ".github/smoke-check.json"),
      dryRun: get("dry-run").trim() === "true"
    }
  };
};

// packages/dependency-release/src/lib/parse-smoke-check-file.ts
var isTarget = (value) => {
  const target = value;
  return typeof target?.url === "string" && target.url !== "" && typeof target.text === "string" && target.text !== "";
};
var isNonEmptyList = (value) => Array.isArray(value) && value.length > 0;
var parseSmokeCheckFile = ({
  json
}) => {
  const parsed = JSON.parse(json);
  if (!isNonEmptyList(parsed.staging) || !isNonEmptyList(parsed.production)) {
    throw new Error(
      "Smoke-check file needs at least one staging and one production URL."
    );
  }
  if (![...parsed.staging, ...parsed.production].every(isTarget)) {
    throw new Error("Every smoke-check target needs a url and a text.");
  }
  return {
    staging: parsed.staging,
    production: parsed.production
  };
};

// packages/dependency-release/src/lib/check-dependency-only-range.ts
var isDependencyUpdate = ({ authorLogin, message }) => authorLogin === "dependabot[bot]" && message.startsWith("DEPS:");
var checkDependencyOnlyRange = ({
  commits,
  complete,
  diverged
}) => {
  if (diverged) {
    return {
      pass: false,
      reason: "Main does not contain the prod commit; release it by hand."
    };
  }
  if (!complete) {
    return {
      pass: false,
      reason: "The range is too long to check in one read; release it by hand."
    };
  }
  if (commits.length === 0) {
    return { pass: false, reason: "Nothing to release: main is at prod." };
  }
  const blocker = commits.find((commit) => !isDependencyUpdate(commit));
  if (blocker) {
    const subject = blocker.message.split("\n")[0];
    return {
      pass: false,
      reason: `Ticket work is waiting for release: ${blocker.sha.slice(0, 7)} ${subject}`
    };
  }
  return { pass: true };
};

// packages/dependency-release/src/lib/check-develop-green.ts
var checkDevelopGreen = ({
  run: run2,
  headSha
}) => {
  const short = headSha.slice(0, 7);
  if (!run2) {
    return { pass: false, reason: `No develop deploy found for ${short}.` };
  }
  if (run2.status !== "completed") {
    return {
      pass: false,
      reason: `The develop deploy for ${short} has not finished.`
    };
  }
  if (run2.conclusion !== "success") {
    return {
      pass: false,
      reason: `The develop deploy for ${short} ended ${run2.conclusion}.`
    };
  }
  return { pass: true };
};

// packages/dependency-release/src/lib/check-no-deploy-active.ts
var checkNoDeployActive = ({
  runs
}) => {
  const active = runs.find((run2) => run2.status !== "completed");
  if (active) {
    return {
      pass: false,
      reason: `A ${active.workflow} run is active: ${active.htmlUrl}`
    };
  }
  return { pass: true };
};

// packages/dependency-release/src/lib/check-staging-free.ts
var checkStagingFree = ({
  stagingSha,
  prodSha
}) => {
  if (stagingSha === prodSha) return { pass: true };
  return {
    pass: false,
    reason: `Staging is in use: staging is at ${stagingSha.slice(0, 7)} and prod at ${prodSha.slice(0, 7)}.`
  };
};

// packages/dependency-release/src/lib/format-messages.ts
var subjectLine = ({ sha, message }) => `\u2022 ${sha.slice(0, 7)} ${message.split("\n")[0]}`;
var formatReleasedAlert = ({
  repo,
  commits
}) => [
  `:large_green_circle: Dependency release shipped to production, ${repo}`,
  ...commits.map(subjectLine)
].join("\n");
var formatDryRunSummary = ({
  repo,
  commits
}) => [
  `Dry run: would release to production, ${repo}`,
  ...commits.map(subjectLine)
].join("\n");
var consequence = ({
  stage,
  tagMoved
}) => {
  if (stage === "checks") return "Nothing was released.";
  if (stage === "staging") {
    return tagMoved ? "Production is untouched. Staging is now ahead of prod, so releases pause until staging is re-tagged or fixed forward." : "Production is untouched and no tags were moved.";
  }
  return tagMoved ? "The prod tag has moved. Check production and re-tag the last good commit if needed." : "Staging has the release. The prod tag was not moved.";
};
var formatFailedAlert = ({
  repo,
  stage,
  reason,
  runUrl,
  tagMoved
}) => [
  `:red_circle: Dependency release failed on ${stage}, ${repo}`,
  `Reason: ${reason}`,
  `Run: ${runUrl}`,
  consequence({ stage, tagMoved })
].join("\n");
var formatSkipSummary = ({ reason }) => `Skipped: ${reason}`;

// packages/dependency-release/src/lib/smoke-check.ts
var pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var checkTarget = async ({
  target,
  fetchPage,
  attempts,
  waitMs
}) => {
  let result = {
    pass: false,
    reason: `${target.url} was not checked.`
  };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await pause(waitMs);
    try {
      const { status, body } = await fetchPage({ url: target.url });
      if (status !== 200) {
        result = { pass: false, reason: `${target.url} returned ${status}.` };
        continue;
      }
      if (!body.includes(target.text)) {
        result = {
          pass: false,
          reason: `${target.url} returned 200 but did not contain "${target.text}".`
        };
        continue;
      }
      return { pass: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = {
        pass: false,
        reason: `${target.url} could not be fetched: ${message}.`
      };
    }
  }
  return result;
};
var smokeCheck = async ({
  targets,
  fetchPage,
  attempts,
  waitMs
}) => {
  for (const target of targets) {
    const result = await checkTarget({ target, fetchPage, attempts, waitMs });
    if (!result.pass) return result;
  }
  return { pass: true };
};

// packages/dependency-release/src/lib/run-release.ts
var DEPLOY_TIMEOUT_MS = 60 * 60 * 1e3;
var SMOKE_ATTEMPTS = 5;
var SMOKE_WAIT_MS = 3e4;
var StageFailure = class extends Error {
};
var errorMessage = (error) => error instanceof Error ? error.message : String(error);
var releaseStage = async ({
  ports,
  tag,
  workflow,
  headSha,
  targets,
  smokeWaitMs,
  onTagMoved
}) => {
  try {
    await ports.moveTag({ tag, sha: headSha });
  } catch (error) {
    throw new StageFailure(
      `The ${tag} tag was not moved: ${errorMessage(error)}`
    );
  }
  onTagMoved();
  let dispatched;
  try {
    dispatched = await ports.dispatchWorkflow({ workflow, ref: tag });
  } catch (error) {
    throw new StageFailure(
      `The ${tag} tag moved to ${headSha.slice(0, 7)} but ${workflow} was not started: ${errorMessage(error)}`
    );
  }
  let run2;
  try {
    run2 = await ports.waitForRun({
      workflow,
      runId: dispatched.runId,
      timeoutMs: DEPLOY_TIMEOUT_MS
    });
  } catch (error) {
    throw new StageFailure(
      `${workflow} did not finish: ${errorMessage(error)} ${dispatched.htmlUrl}`
    );
  }
  if (run2.conclusion !== "success") {
    throw new StageFailure(
      `${workflow} ended ${run2.conclusion}: ${run2.htmlUrl}`
    );
  }
  const smoke = await smokeCheck({
    targets,
    fetchPage: ports.fetchPage,
    attempts: SMOKE_ATTEMPTS,
    waitMs: smokeWaitMs
  });
  if (!smoke.pass) throw new StageFailure(smoke.reason);
};
var runRelease = async ({
  ports,
  config,
  smokeWaitMs = SMOKE_WAIT_MS
}) => {
  const skip = async ({
    reason
  }) => {
    await ports.writeSummary({ text: formatSkipSummary({ reason }) });
    return { kind: "skipped", reason };
  };
  const fail = async ({
    stage,
    reason,
    tagMoved
  }) => {
    const text2 = formatFailedAlert({
      repo: config.repo,
      stage,
      reason,
      runUrl: config.runUrl,
      tagMoved
    });
    await ports.writeSummary({ text: text2 });
    await ports.postAlert({ text: text2 });
    return { kind: "failed", stage, reason };
  };
  let candidate;
  try {
    const headSha2 = await ports.headOfBranch({ branch: config.mainBranch });
    const stagingSha2 = await ports.tagSha({ tag: "staging" });
    const prodSha2 = await ports.tagSha({ tag: "prod" });
    const range = await ports.commitsBetween({ base: prodSha2, head: headSha2 });
    const gates = [
      async () => checkDependencyOnlyRange(range),
      async () => checkStagingFree({ stagingSha: stagingSha2, prodSha: prodSha2 }),
      async () => checkDevelopGreen({
        run: await ports.latestRun({
          workflow: config.developWorkflow,
          headSha: headSha2
        }),
        headSha: headSha2
      }),
      async () => checkNoDeployActive({
        runs: await ports.activeRuns({
          workflows: [config.stagingWorkflow, config.productionWorkflow]
        })
      })
    ];
    for (const gate of gates) {
      const result = await gate();
      if (!result.pass) return skip({ reason: result.reason });
    }
    let smokeTargets2;
    try {
      smokeTargets2 = parseSmokeCheckFile({
        json: await ports.readFile({
          path: config.smokeCheckPath,
          ref: headSha2
        })
      });
    } catch (error) {
      throw new Error(`${config.smokeCheckPath}: ${errorMessage(error)}`, {
        cause: error
      });
    }
    candidate = {
      headSha: headSha2,
      stagingSha: stagingSha2,
      prodSha: prodSha2,
      commits: range.commits,
      smokeTargets: smokeTargets2
    };
  } catch (error) {
    return fail({
      stage: "checks",
      reason: errorMessage(error),
      tagMoved: false
    });
  }
  const { headSha, stagingSha, prodSha, commits, smokeTargets } = candidate;
  if (config.dryRun) {
    await ports.writeSummary({
      text: formatDryRunSummary({ repo: config.repo, commits })
    });
    return { kind: "would-release", commits };
  }
  let stagingTagMoved = false;
  try {
    const unmoved = await ports.tagSha({ tag: "staging" }) === stagingSha && await ports.tagSha({ tag: "prod" }) === prodSha;
    if (!unmoved) throw new StageFailure("A tag moved during the run.");
    await releaseStage({
      ports,
      tag: "staging",
      workflow: config.stagingWorkflow,
      headSha,
      targets: smokeTargets.staging,
      smokeWaitMs,
      onTagMoved: () => {
        stagingTagMoved = true;
      }
    });
  } catch (error) {
    return fail({
      stage: "staging",
      reason: errorMessage(error),
      tagMoved: stagingTagMoved
    });
  }
  let prodTagMoved = false;
  try {
    if (await ports.tagSha({ tag: "prod" }) !== prodSha) {
      throw new StageFailure("A tag moved during the run.");
    }
    await releaseStage({
      ports,
      tag: "prod",
      workflow: config.productionWorkflow,
      headSha,
      targets: smokeTargets.production,
      smokeWaitMs,
      onTagMoved: () => {
        prodTagMoved = true;
      }
    });
  } catch (error) {
    return fail({
      stage: "production",
      reason: errorMessage(error),
      tagMoved: prodTagMoved
    });
  }
  const text = formatReleasedAlert({ repo: config.repo, commits });
  await ports.writeSummary({ text });
  await ports.postAlert({ text });
  return { kind: "released", commits };
};

// node_modules/universal-user-agent/index.js
function getUserAgent() {
  if (typeof navigator === "object" && "userAgent" in navigator) {
    return navigator.userAgent;
  }
  if (typeof process === "object" && process.version !== void 0) {
    return `Node.js/${process.version.substr(1)} (${process.platform}; ${process.arch})`;
  }
  return "<environment undetectable>";
}

// node_modules/@octokit/endpoint/dist-bundle/index.js
var VERSION = "0.0.0-development";
var userAgent = `octokit-endpoint.js/${VERSION} ${getUserAgent()}`;
var DEFAULTS = {
  method: "GET",
  baseUrl: "https://api.github.com",
  headers: {
    accept: "application/vnd.github.v3+json",
    "user-agent": userAgent
  },
  mediaType: {
    format: ""
  }
};
function lowercaseKeys(object) {
  if (!object) {
    return {};
  }
  return Object.keys(object).reduce((newObj, key) => {
    newObj[key.toLowerCase()] = object[key];
    return newObj;
  }, {});
}
function isPlainObject(value) {
  if (typeof value !== "object" || value === null) return false;
  if (Object.prototype.toString.call(value) !== "[object Object]") return false;
  const proto = Object.getPrototypeOf(value);
  if (proto === null) return true;
  const Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
  return typeof Ctor === "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
function mergeDeep(defaults, options) {
  const result = Object.assign({}, defaults);
  Object.keys(options).forEach((key) => {
    if (isPlainObject(options[key])) {
      if (!(key in defaults)) Object.assign(result, { [key]: options[key] });
      else result[key] = mergeDeep(defaults[key], options[key]);
    } else {
      Object.assign(result, { [key]: options[key] });
    }
  });
  return result;
}
function removeUndefinedProperties(obj) {
  for (const key in obj) {
    if (obj[key] === void 0) {
      delete obj[key];
    }
  }
  return obj;
}
function merge(defaults, route, options) {
  if (typeof route === "string") {
    let [method, url] = route.split(" ");
    options = Object.assign(url ? { method, url } : { url: method }, options);
  } else {
    options = Object.assign({}, route);
  }
  options.headers = lowercaseKeys(options.headers);
  removeUndefinedProperties(options);
  removeUndefinedProperties(options.headers);
  const mergedOptions = mergeDeep(defaults || {}, options);
  if (options.url === "/graphql") {
    if (defaults && defaults.mediaType.previews?.length) {
      mergedOptions.mediaType.previews = defaults.mediaType.previews.filter(
        (preview) => !mergedOptions.mediaType.previews.includes(preview)
      ).concat(mergedOptions.mediaType.previews);
    }
    mergedOptions.mediaType.previews = (mergedOptions.mediaType.previews || []).map((preview) => preview.replace(/-preview/, ""));
  }
  return mergedOptions;
}
function addQueryParameters(url, parameters) {
  const separator = /\?/.test(url) ? "&" : "?";
  const names = Object.keys(parameters);
  if (names.length === 0) {
    return url;
  }
  return url + separator + names.map((name) => {
    if (name === "q") {
      return "q=" + parameters.q.split("+").map(encodeURIComponent).join("+");
    }
    return `${name}=${encodeURIComponent(parameters[name])}`;
  }).join("&");
}
var urlVariableRegex = /\{[^{}}]+\}/g;
function removeNonChars(variableName) {
  return variableName.replace(/(?:^\W+)|(?:(?<!\W)\W+$)/g, "").split(/,/);
}
function extractUrlVariableNames(url) {
  const matches = url.match(urlVariableRegex);
  if (!matches) {
    return [];
  }
  return matches.map(removeNonChars).reduce((a, b) => a.concat(b), []);
}
function omit(object, keysToOmit) {
  const result = { __proto__: null };
  for (const key of Object.keys(object)) {
    if (keysToOmit.indexOf(key) === -1) {
      result[key] = object[key];
    }
  }
  return result;
}
function encodeReserved(str) {
  return str.split(/(%[0-9A-Fa-f]{2})/g).map(function(part) {
    if (!/%[0-9A-Fa-f]/.test(part)) {
      part = encodeURI(part).replace(/%5B/g, "[").replace(/%5D/g, "]");
    }
    return part;
  }).join("");
}
function encodeUnreserved(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, function(c) {
    return "%" + c.charCodeAt(0).toString(16).toUpperCase();
  });
}
function encodeValue(operator, value, key) {
  value = operator === "+" || operator === "#" ? encodeReserved(value) : encodeUnreserved(value);
  if (key) {
    return encodeUnreserved(key) + "=" + value;
  } else {
    return value;
  }
}
function isDefined(value) {
  return value !== void 0 && value !== null;
}
function isKeyOperator(operator) {
  return operator === ";" || operator === "&" || operator === "?";
}
function getValues(context, operator, key, modifier) {
  var value = context[key], result = [];
  if (isDefined(value) && value !== "") {
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
      value = value.toString();
      if (modifier && modifier !== "*") {
        value = value.substring(0, parseInt(modifier, 10));
      }
      result.push(
        encodeValue(operator, value, isKeyOperator(operator) ? key : "")
      );
    } else {
      if (modifier === "*") {
        if (Array.isArray(value)) {
          value.filter(isDefined).forEach(function(value2) {
            result.push(
              encodeValue(operator, value2, isKeyOperator(operator) ? key : "")
            );
          });
        } else {
          Object.keys(value).forEach(function(k) {
            if (isDefined(value[k])) {
              result.push(encodeValue(operator, value[k], k));
            }
          });
        }
      } else {
        const tmp = [];
        if (Array.isArray(value)) {
          value.filter(isDefined).forEach(function(value2) {
            tmp.push(encodeValue(operator, value2));
          });
        } else {
          Object.keys(value).forEach(function(k) {
            if (isDefined(value[k])) {
              tmp.push(encodeUnreserved(k));
              tmp.push(encodeValue(operator, value[k].toString()));
            }
          });
        }
        if (isKeyOperator(operator)) {
          result.push(encodeUnreserved(key) + "=" + tmp.join(","));
        } else if (tmp.length !== 0) {
          result.push(tmp.join(","));
        }
      }
    }
  } else {
    if (operator === ";") {
      if (isDefined(value)) {
        result.push(encodeUnreserved(key));
      }
    } else if (value === "" && (operator === "&" || operator === "?")) {
      result.push(encodeUnreserved(key) + "=");
    } else if (value === "") {
      result.push("");
    }
  }
  return result;
}
function parseUrl(template) {
  return {
    expand: expand.bind(null, template)
  };
}
function expand(template, context) {
  var operators = ["+", "#", ".", "/", ";", "?", "&"];
  template = template.replace(
    /\{([^\{\}]+)\}|([^\{\}]+)/g,
    function(_, expression, literal) {
      if (expression) {
        let operator = "";
        const values = [];
        if (operators.indexOf(expression.charAt(0)) !== -1) {
          operator = expression.charAt(0);
          expression = expression.substr(1);
        }
        expression.split(/,/g).forEach(function(variable) {
          var tmp = /([^:\*]*)(?::(\d+)|(\*))?/.exec(variable);
          values.push(
            ...getValues(context, operator, tmp[1], tmp[2] || tmp[3])
          );
        });
        if (operator && operator !== "+") {
          var separator = ",";
          if (operator === "?") {
            separator = "&";
          } else if (operator !== "#") {
            separator = operator;
          }
          return (values.length !== 0 ? operator : "") + values.join(separator);
        } else {
          return values.join(",");
        }
      } else {
        return encodeReserved(literal);
      }
    }
  );
  if (template === "/") {
    return template;
  } else {
    return template.replace(/\/$/, "");
  }
}
function parse(options) {
  let method = options.method.toUpperCase();
  let url = (options.url || "/").replace(/:([a-z]\w+)/g, "{$1}");
  let headers = Object.assign({}, options.headers);
  let body;
  let parameters = omit(options, [
    "method",
    "baseUrl",
    "url",
    "headers",
    "request",
    "mediaType"
  ]);
  const urlVariableNames = extractUrlVariableNames(url);
  url = parseUrl(url).expand(parameters);
  if (!/^http/.test(url)) {
    url = options.baseUrl + url;
  }
  const omittedParameters = Object.keys(options).filter((option) => urlVariableNames.includes(option)).concat("baseUrl");
  const remainingParameters = omit(parameters, omittedParameters);
  const isBinaryRequest = /application\/octet-stream/i.test(headers.accept);
  if (!isBinaryRequest) {
    if (options.mediaType.format) {
      headers.accept = headers.accept.split(/,/).map(
        (format) => format.replace(
          /application\/vnd(\.\w+)(\.v3)?(\.\w+)?(\+json)?$/,
          `application/vnd$1$2.${options.mediaType.format}`
        )
      ).join(",");
    }
    if (url.endsWith("/graphql")) {
      if (options.mediaType.previews?.length) {
        const previewsFromAcceptHeader = headers.accept.match(/(?<![\w-])[\w-]+(?=-preview)/g) || [];
        headers.accept = previewsFromAcceptHeader.concat(options.mediaType.previews).map((preview) => {
          const format = options.mediaType.format ? `.${options.mediaType.format}` : "+json";
          return `application/vnd.github.${preview}-preview${format}`;
        }).join(",");
      }
    }
  }
  if (["GET", "HEAD"].includes(method)) {
    url = addQueryParameters(url, remainingParameters);
  } else {
    if ("data" in remainingParameters) {
      body = remainingParameters.data;
    } else {
      if (Object.keys(remainingParameters).length) {
        body = remainingParameters;
      }
    }
  }
  if (!headers["content-type"] && typeof body !== "undefined") {
    headers["content-type"] = "application/json; charset=utf-8";
  }
  if (["PATCH", "PUT"].includes(method) && typeof body === "undefined") {
    body = "";
  }
  return Object.assign(
    { method, url, headers },
    typeof body !== "undefined" ? { body } : null,
    options.request ? { request: options.request } : null
  );
}
function endpointWithDefaults(defaults, route, options) {
  return parse(merge(defaults, route, options));
}
function withDefaults(oldDefaults, newDefaults) {
  const DEFAULTS2 = merge(oldDefaults, newDefaults);
  const endpoint2 = endpointWithDefaults.bind(null, DEFAULTS2);
  return Object.assign(endpoint2, {
    DEFAULTS: DEFAULTS2,
    defaults: withDefaults.bind(null, DEFAULTS2),
    merge: merge.bind(null, DEFAULTS2),
    parse
  });
}
var endpoint = withDefaults(null, DEFAULTS);

// node_modules/content-type/dist/index.js
var SP = 32;
var HTAB = 9;
var SEMI = 59;
var EQ = 61;
var DQUOTE = 34;
var BSLASH = 92;
var COMMA = 44;
var LOWER_CASE = 1;
var OWS = 2;
var SEMI_FLAG = 4;
var COMMA_FLAG = 8;
var TOKEN_FLAG = 16;
var NON_ASCII = 65280;
var CASE_FLAGS = LOWER_CASE | NON_ASCII;
var CHAR_MAP = new Uint8Array(256);
CHAR_MAP[HTAB] |= OWS;
CHAR_MAP[SP] |= OWS;
CHAR_MAP[SEMI] |= SEMI_FLAG;
CHAR_MAP[COMMA] |= COMMA_FLAG;
for (let code = 128; code <= 255; code++) {
  CHAR_MAP[code] |= LOWER_CASE;
}
for (const char of "!#$%&'*+-.^_`|~") {
  CHAR_MAP[char.charCodeAt(0)] |= TOKEN_FLAG;
}
for (let code = 48; code <= 57; code++) {
  CHAR_MAP[code] |= TOKEN_FLAG;
}
for (let code = 65; code <= 90; code++) {
  CHAR_MAP[code] |= LOWER_CASE | TOKEN_FLAG;
}
for (let code = 97; code <= 122; code++) {
  CHAR_MAP[code] |= TOKEN_FLAG;
}
var NullObject = /* @__PURE__ */ (() => {
  const C = function() {
  };
  C.prototype = /* @__PURE__ */ Object.create(null);
  return C;
})();
function parse2(header, options) {
  const stopFlags = SEMI_FLAG | (options?.comma === true ? COMMA_FLAG : 0);
  const len = header.length;
  let valueStart = options?.start ?? 0;
  while ((CHAR_MAP[header.charCodeAt(valueStart)] & OWS) !== 0) {
    valueStart++;
  }
  let index = valueStart;
  let typeFlags = 0;
  let whitespace = -1;
  let stop = options?.parameters === false ? COMMA_FLAG : 0;
  while (index < len) {
    const code = header.charCodeAt(index);
    const flags = CHAR_MAP[code];
    if ((flags & stopFlags) !== 0) {
      stop |= flags & COMMA_FLAG;
      break;
    }
    if ((flags & OWS) !== 0) {
      if (whitespace === -1)
        whitespace = index;
    } else {
      whitespace = -1;
    }
    typeFlags |= code & NON_ASCII | flags;
    index++;
  }
  const valueEnd = whitespace === -1 ? index : whitespace;
  const value = header.slice(valueStart, valueEnd);
  const type = (typeFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
  if (index === len || stop !== 0) {
    return { type, index, parameters: new NullObject() };
  }
  return parseParameters(header, type, index, len, stopFlags);
}
function parseParameters(header, type, index, len, stopFlags) {
  const parameters = new NullObject();
  parameter: while (index < len) {
    index++;
    while ((CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0) {
      index++;
    }
    const keyStart = index;
    let keyFlags = 0;
    let keyWhitespace = -1;
    while (index < len) {
      const code = header.charCodeAt(index);
      const flags = CHAR_MAP[code];
      if ((flags & stopFlags) !== 0) {
        if ((flags & COMMA_FLAG) !== 0)
          break parameter;
        continue parameter;
      }
      if (code === EQ) {
        const keyEnd = keyWhitespace === -1 ? index : keyWhitespace;
        const value = header.slice(keyStart, keyEnd);
        const key = (keyFlags & CASE_FLAGS) === 0 ? value : value.toLowerCase();
        index++;
        while ((CHAR_MAP[header.charCodeAt(index)] & OWS) !== 0) {
          index++;
        }
        if (index < len && header.charCodeAt(index) === DQUOTE) {
          const quotedStart = ++index;
          let escaped = false;
          while (index < len) {
            const code2 = header.charCodeAt(index);
            if (code2 === DQUOTE) {
              if (parameters[key] === void 0) {
                parameters[key] = escaped ? unescapeQuotedPairs(header, quotedStart, index) : header.slice(quotedStart, index);
              }
              index++;
              let stop2 = 0;
              while (index < len) {
                const code3 = header.charCodeAt(index);
                const flags2 = CHAR_MAP[code3];
                if ((flags2 & stopFlags) !== 0) {
                  stop2 = flags2 & COMMA_FLAG;
                  break;
                }
                index++;
              }
              if (stop2 !== 0)
                break parameter;
              continue parameter;
            }
            if (code2 === BSLASH && index + 1 < len) {
              escaped = true;
              index += 2;
              continue;
            }
            index++;
          }
          continue parameter;
        }
        const valueStart = index;
        let stop = 0;
        let valueWhitespace = -1;
        while (index < len) {
          const code2 = header.charCodeAt(index);
          const flags2 = CHAR_MAP[code2];
          if ((flags2 & stopFlags) !== 0) {
            stop = flags2 & COMMA_FLAG;
            break;
          }
          if ((flags2 & OWS) !== 0) {
            if (valueWhitespace === -1)
              valueWhitespace = index;
          } else {
            valueWhitespace = -1;
          }
          index++;
        }
        if (parameters[key] === void 0) {
          const valueEnd = valueWhitespace === -1 ? index : valueWhitespace;
          parameters[key] = header.slice(valueStart, valueEnd);
        }
        if (stop !== 0)
          break parameter;
        continue parameter;
      }
      if ((flags & OWS) !== 0) {
        if (keyWhitespace === -1)
          keyWhitespace = index;
      } else {
        keyWhitespace = -1;
      }
      keyFlags |= code & NON_ASCII | flags;
      index++;
    }
  }
  return { type, index, parameters };
}
function unescapeQuotedPairs(str, start, end) {
  let result = "";
  for (let index = start; index < end; index++) {
    if (str.charCodeAt(index) === BSLASH) {
      result += str.slice(start, index);
      start = ++index;
    }
  }
  return result + str.slice(start, end);
}

// node_modules/json-with-bigint/json-with-bigint.js
var intRegex = /^-?\d+$/;
var noiseValue = /^-?\d+n+$/;
var originalStringify = JSON.stringify;
var originalParse = JSON.parse;
var customFormat = /^-?\d+n$/;
var bigIntsStringify = /([\[:])?"(-?\d+)n"($|\s*[,\}\]])/g;
var noiseStringify = /([\[:])?("-?\d+n+)n("$|"\s*[,\}\]])/g;
var isUnstringifiable = (val) => val === void 0 || typeof val === "function" || typeof val === "symbol";
var isRawJSON = (val) => typeof JSON.isRawJSON === "function" && JSON.isRawJSON(val);
var decodeMarkedString = (value) => {
  if (typeof value !== "string") return value;
  if (customFormat.test(value)) return BigInt(value.slice(0, -1));
  if (noiseValue.test(value)) return value.slice(0, -1);
  return value;
};
var applyUserReviver = (reviver, thisArg, key, value, context) => {
  if (typeof reviver !== "function") return value;
  return reviver.call(thisArg, key, value, context);
};
var stringifyIteratively = (rootValue, replacer, spaceParam) => {
  let space = "";
  if (typeof spaceParam === "number") {
    space = " ".repeat(Math.min(10, Math.max(0, Math.floor(spaceParam))));
  } else if (typeof spaceParam === "string") {
    space = spaceParam.slice(0, 10);
  }
  const isFunctionReplacer = typeof replacer === "function";
  const propertyList = Array.isArray(replacer) ? new Set(replacer.map(String)) : null;
  const supportsRawJSON = "rawJSON" in JSON;
  const prepareVal = (parent, key, val) => {
    const isObject = val !== null && typeof val === "object";
    const hasToJSON = isObject && typeof val.toJSON === "function";
    if (hasToJSON) {
      val = val.toJSON(key);
    }
    if (isFunctionReplacer) {
      val = replacer.call(parent, key, val);
    }
    const isPostReplacerObject = val !== null && typeof val === "object";
    if (isPostReplacerObject) {
      const isPrimitiveWrapper = val instanceof Number || val instanceof String || val instanceof Boolean;
      if (isPrimitiveWrapper) {
        val = val.valueOf();
      }
    }
    if (!supportsRawJSON && typeof val === "string" && noiseValue.test(val)) {
      return val + "n";
    }
    if (typeof val === "bigint") {
      if (supportsRawJSON) return JSON.rawJSON(val.toString());
      return val.toString() + "n";
    }
    return val;
  };
  const rootProcessed = prepareVal({ "": rootValue }, "", rootValue);
  if (isUnstringifiable(rootProcessed)) {
    return void 0;
  }
  const isRootPrimitive = rootProcessed === null || typeof rootProcessed !== "object";
  const isRootNativeRawJSON = isRawJSON(rootProcessed);
  if (isRootPrimitive || isRootNativeRawJSON) {
    return originalStringify(rootProcessed);
  }
  const createStackNode = (parent, key, val) => {
    const isArray = Array.isArray(val);
    return {
      parent,
      key,
      val,
      isArray,
      length: isArray ? val.length : 0,
      keys: isArray ? null : Object.keys(val),
      index: 0,
      first: true
    };
  };
  const chunks = [];
  let level = 0;
  const stack = [createStackNode({ "": rootProcessed }, "", rootProcessed)];
  const visited = new WeakSet([rootProcessed]);
  while (stack.length > 0) {
    const node = stack[stack.length - 1];
    if (node.index === 0) {
      chunks.push(node.isArray ? "[" : "{");
      level++;
    }
    let isDone = false;
    if (node.isArray) {
      if (node.index < node.length) {
        if (!node.first) chunks.push(",");
        if (space) chunks.push("\n" + space.repeat(level));
        const childRaw = node.val[node.index];
        const childVal = prepareVal(node.val, String(node.index), childRaw);
        if (isUnstringifiable(childVal)) {
          chunks.push("null");
          node.first = false;
          node.index++;
        } else {
          const isComplexObject = childVal !== null && typeof childVal === "object";
          const isNativeRaw = isRawJSON(childVal);
          if (isComplexObject && !isNativeRaw) {
            if (visited.has(childVal)) {
              throw new TypeError("Converting circular structure to JSON");
            }
            visited.add(childVal);
            stack.push(createStackNode(node.val, String(node.index), childVal));
            node.first = false;
            node.index++;
          } else {
            chunks.push(originalStringify(childVal));
            node.first = false;
            node.index++;
          }
        }
      } else {
        isDone = true;
      }
    } else {
      while (node.index < node.keys.length) {
        const k = node.keys[node.index++];
        const isFilteredOutByArray = propertyList && !propertyList.has(k);
        if (isFilteredOutByArray) continue;
        const childRaw = node.val[k];
        const childVal = prepareVal(node.val, k, childRaw);
        if (isUnstringifiable(childVal)) continue;
        if (!node.first) chunks.push(",");
        if (space) {
          chunks.push("\n" + space.repeat(level) + originalStringify(k) + ": ");
        } else {
          chunks.push(originalStringify(k) + ":");
        }
        const isComplexObject = childVal !== null && typeof childVal === "object";
        const isNativeRaw = isRawJSON(childVal);
        if (isComplexObject && !isNativeRaw) {
          if (visited.has(childVal)) {
            throw new TypeError("Converting circular structure to JSON");
          }
          visited.add(childVal);
          stack.push(createStackNode(node.val, k, childVal));
          node.first = false;
          break;
        } else {
          chunks.push(originalStringify(childVal));
          node.first = false;
        }
      }
      const isNodeFullyProcessed = node.index >= node.keys.length && stack[stack.length - 1] === node;
      if (isNodeFullyProcessed) {
        isDone = true;
      }
    }
    if (isDone) {
      level--;
      if (!node.first && space) chunks.push("\n" + space.repeat(level));
      chunks.push(node.isArray ? "]" : "}");
      visited.delete(node.val);
      stack.pop();
    }
  }
  return chunks.join("");
};
var createStringifyReplacer = (replacer, mapBigInt, markNoise) => {
  const isFunctionReplacer = typeof replacer === "function";
  const propertyList = Array.isArray(replacer) ? new Set(replacer.map(String)) : null;
  let isTopLevel = true;
  return function(key, val) {
    const isPlainHolderObject = typeof this === "object" && this !== null && !Array.isArray(this);
    const isFilteredKey = !isTopLevel && propertyList !== null && isPlainHolderObject && !propertyList.has(String(key));
    isTopLevel = false;
    if (isFilteredKey) return void 0;
    if (isFunctionReplacer) {
      val = replacer.call(this, key, val);
    }
    if (markNoise && typeof val === "string" && noiseValue.test(val)) {
      return val + "n";
    }
    if (typeof val === "bigint") {
      return mapBigInt(val);
    }
    return val;
  };
};
var JSONStringify = (value, replacer, space) => {
  try {
    const supportsRawJSON = "rawJSON" in JSON;
    if (supportsRawJSON) {
      return originalStringify(
        value,
        createStringifyReplacer(
          replacer,
          (val) => JSON.rawJSON(val.toString()),
          false
        ),
        space
      );
    }
    if (!value && typeof value !== "bigint") {
      return originalStringify(value, replacer, space);
    }
    const convertedToCustomJSON = originalStringify(
      value,
      createStringifyReplacer(replacer, (val) => val.toString() + "n", true),
      space
    );
    if (convertedToCustomJSON === void 0) return void 0;
    const processedJSON = convertedToCustomJSON.replace(
      bigIntsStringify,
      "$1$2$3"
    );
    return processedJSON.replace(noiseStringify, "$1$2$3");
  } catch (error) {
    if (error instanceof RangeError) {
      const convertedJSON = stringifyIteratively(value, replacer, space);
      if (convertedJSON === void 0) return void 0;
      const supportsRawJSON = "rawJSON" in JSON;
      if (supportsRawJSON) return convertedJSON;
      const processedJSON = convertedJSON.replace(bigIntsStringify, "$1$2$3");
      return processedJSON.replace(noiseStringify, "$1$2$3");
    }
    throw error;
  }
};
var featureCache = /* @__PURE__ */ new Map();
var isContextSourceSupported = () => {
  const parseFingerprint = JSON.parse.toString();
  if (featureCache.has(parseFingerprint)) {
    return featureCache.get(parseFingerprint);
  }
  try {
    const result = JSON.parse(
      "1",
      (_, __, context) => !!context?.source && context.source === "1"
    );
    featureCache.set(parseFingerprint, result);
    return result;
  } catch {
    featureCache.set(parseFingerprint, false);
    return false;
  }
};
var convertMarkedBigIntsReviver = function(key, value, context, userReviver) {
  value = decodeMarkedString(value);
  return applyUserReviver(userReviver, this, key, value, context);
};
var JSONParseV2 = (text, reviver) => {
  return JSON.parse(text, function(key, value, context) {
    const isNumber = typeof value === "number";
    const isBigNumber = isNumber && (value > Number.MAX_SAFE_INTEGER || value < Number.MIN_SAFE_INTEGER);
    const hasSource = context !== void 0 && typeof context.source === "string";
    const isIntSource = hasSource && intRegex.test(context.source);
    const isBigInt = isBigNumber && isIntSource;
    if (isBigInt) value = BigInt(context.source);
    return applyUserReviver(reviver, this, key, value, context);
  });
};
var MAX_INT = Number.MAX_SAFE_INTEGER.toString();
var MAX_DIGITS = MAX_INT.length;
var stringsOrLargeNumbers = /"(?:[^"\\]|\\.)*"|-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/g;
var noiseValueWithQuotes = /^"-?\d+n+"$/;
var jsonWhitespace = /* @__PURE__ */ new Set([" ", "	", "\r", "\n"]);
var isFollowedByColon = (text, startIndex) => {
  let index = startIndex;
  while (jsonWhitespace.has(text[index])) {
    index++;
  }
  return text[index] === ":";
};
var applyReviverIteratively = (parsed, userReviver) => {
  const rootHolder = { "": parsed };
  const stack = [{ parent: rootHolder, key: "", visited: false }];
  while (stack.length > 0) {
    const node = stack[stack.length - 1];
    if (!node.visited) {
      node.visited = true;
      const value = node.parent[node.key];
      const isComplexObject = value !== null && typeof value === "object";
      if (isComplexObject) {
        const keys = Object.keys(value);
        for (let i = keys.length - 1; i >= 0; i--) {
          stack.push({ parent: value, key: keys[i], visited: false });
        }
      }
    } else {
      const { parent, key } = node;
      let value = decodeMarkedString(parent[key]);
      value = applyUserReviver(userReviver, parent, key, value);
      const isDeleted = value === void 0;
      if (isDeleted) {
        Reflect.deleteProperty(parent, key);
      } else {
        Reflect.defineProperty(parent, key, {
          value,
          writable: true,
          enumerable: true,
          configurable: true
        });
      }
      stack.pop();
    }
  }
  return rootHolder[""];
};
var serializeBigInts = (text) => {
  return text.replace(
    stringsOrLargeNumbers,
    (match, digits, fractional, exponential, offset) => {
      const isString = match[0] === '"';
      const isNoise = isString && noiseValueWithQuotes.test(match);
      if (isNoise) {
        const afterMatch = offset + match.length;
        const isPropertyName = isFollowedByColon(text, afterMatch);
        if (isPropertyName) return match;
        return match.slice(0, -1) + 'n"';
      }
      const hasFractionalOrExponential = fractional || exponential;
      const isLessThanMaxSafeInt = digits && (digits.length < MAX_DIGITS || digits.length === MAX_DIGITS && digits <= MAX_INT);
      const isStandardValue = isString || hasFractionalOrExponential || isLessThanMaxSafeInt;
      if (isStandardValue) return match;
      return '"' + match + 'n"';
    }
  );
};
var createGuardedReviver = (reviver, onError) => {
  if (typeof reviver !== "function") return reviver;
  return function(...args) {
    try {
      return Reflect.apply(reviver, this, args);
    } catch (error) {
      onError();
      throw error;
    }
  };
};
var JSONParse = (text, reviver) => {
  if (typeof text !== "string" || !text) return originalParse(text, reviver);
  let reviverFailed = false;
  const guardedReviver = createGuardedReviver(reviver, () => {
    reviverFailed = true;
  });
  try {
    if (isContextSourceSupported()) return JSONParseV2(text, guardedReviver);
    const serializedData = serializeBigInts(text);
    return originalParse(serializedData, function(key, value, context) {
      return convertMarkedBigIntsReviver.call(
        this,
        key,
        value,
        context,
        guardedReviver
      );
    });
  } catch (error) {
    if (error instanceof RangeError && !reviverFailed) {
      const serializedData = serializeBigInts(text);
      const parsed = originalParse(serializedData);
      return applyReviverIteratively(parsed, reviver);
    }
    throw error;
  }
};

// node_modules/@octokit/request-error/dist-src/index.js
var RequestError = class extends Error {
  name;
  /**
   * http status code
   */
  status;
  /**
   * Request options that lead to the error.
   */
  request;
  /**
   * Response object if a response was received
   */
  response;
  constructor(message, statusCode, options) {
    super(message, { cause: options.cause });
    this.name = "HttpError";
    this.status = Number.parseInt(statusCode);
    if (Number.isNaN(this.status)) {
      this.status = 0;
    }
    if ("response" in options) {
      this.response = options.response;
    }
    const requestCopy = Object.assign({}, options.request);
    if (options.request.headers.authorization) {
      requestCopy.headers = Object.assign({}, options.request.headers, {
        authorization: options.request.headers.authorization.replace(
          /(?<! ) .*$/,
          " [REDACTED]"
        )
      });
    }
    requestCopy.url = requestCopy.url.replace(/\bclient_secret=\w+/g, "client_secret=[REDACTED]").replace(/\baccess_token=\w+/g, "access_token=[REDACTED]");
    this.request = requestCopy;
  }
};

// node_modules/@octokit/request/dist-bundle/index.js
var VERSION2 = "10.0.19";
var defaults_default = {
  headers: {
    "user-agent": `octokit-request.js/${VERSION2} ${getUserAgent()}`
  }
};
function isPlainObject2(value) {
  if (typeof value !== "object" || value === null) return false;
  if (Object.prototype.toString.call(value) !== "[object Object]") return false;
  const proto = Object.getPrototypeOf(value);
  if (proto === null) return true;
  const Ctor = Object.prototype.hasOwnProperty.call(proto, "constructor") && proto.constructor;
  return typeof Ctor === "function" && Ctor instanceof Ctor && Function.prototype.call(Ctor) === Function.prototype.call(value);
}
var noop = () => "";
async function fetchWrapper(requestOptions) {
  const fetch2 = requestOptions.request?.fetch || globalThis.fetch;
  if (!fetch2) {
    throw new Error(
      "fetch is not set. Please pass a fetch implementation as new Octokit({ request: { fetch }}). Learn more at https://github.com/octokit/octokit.js/#fetch-missing"
    );
  }
  const log = requestOptions.request?.log || console;
  const parseSuccessResponseBody = requestOptions.request?.parseSuccessResponseBody !== false;
  const body = isPlainObject2(requestOptions.body) || Array.isArray(requestOptions.body) ? JSONStringify(requestOptions.body) : requestOptions.body;
  const requestHeaders = Object.fromEntries(
    Object.entries(requestOptions.headers).map(([name, value]) => [
      name,
      String(value)
    ])
  );
  let fetchResponse;
  try {
    fetchResponse = await fetch2(requestOptions.url, {
      method: requestOptions.method,
      body,
      redirect: requestOptions.request?.redirect,
      headers: requestHeaders,
      signal: requestOptions.request?.signal,
      // duplex must be set if request.body is ReadableStream or Async Iterables.
      // See https://fetch.spec.whatwg.org/#dom-requestinit-duplex.
      ...requestOptions.body && { duplex: "half" }
    });
  } catch (error) {
    let message = "Unknown Error";
    if (error instanceof Error) {
      if (error.name === "AbortError") {
        error.status = 500;
        throw error;
      }
      message = error.message;
      if (error.name === "TypeError" && "cause" in error) {
        if (error.cause instanceof Error) {
          message = error.cause.message;
        } else if (typeof error.cause === "string") {
          message = error.cause;
        }
      }
    }
    const requestError = new RequestError(message, 500, {
      request: requestOptions
    });
    requestError.cause = error;
    throw requestError;
  }
  const status = fetchResponse.status;
  const url = fetchResponse.url;
  const responseHeaders = Object.fromEntries(fetchResponse.headers);
  const octokitResponse = {
    url,
    status,
    headers: responseHeaders,
    data: ""
  };
  if ("deprecation" in responseHeaders) {
    const matches = responseHeaders.link && responseHeaders.link.match(/<([^<>]+)>; rel="deprecation"/);
    const deprecationLink = matches && matches.pop();
    log.warn(
      `[@octokit/request] "${requestOptions.method} ${requestOptions.url}" is deprecated. It is scheduled to be removed on ${responseHeaders.sunset}${deprecationLink ? `. See ${deprecationLink}` : ""}`
    );
  }
  if (status === 204 || status === 205) {
    return octokitResponse;
  }
  if (requestOptions.method === "HEAD") {
    if (status < 400) {
      return octokitResponse;
    }
    throw new RequestError(fetchResponse.statusText, status, {
      response: octokitResponse,
      request: requestOptions
    });
  }
  if (status === 304) {
    octokitResponse.data = await getResponseData(fetchResponse);
    throw new RequestError("Not modified", status, {
      response: octokitResponse,
      request: requestOptions
    });
  }
  if (status >= 400) {
    octokitResponse.data = await getResponseData(fetchResponse);
    throw new RequestError(toErrorMessage(octokitResponse.data), status, {
      response: octokitResponse,
      request: requestOptions
    });
  }
  octokitResponse.data = parseSuccessResponseBody ? await getResponseData(fetchResponse) : fetchResponse.body;
  return octokitResponse;
}
async function getResponseData(response) {
  const contentType = response.headers.get("content-type");
  if (!contentType) {
    return response.text().catch(noop);
  }
  const mimetype = parse2(contentType);
  if (isJSONResponse(mimetype)) {
    let text = "";
    try {
      text = await response.text();
      return JSONParse(text);
    } catch (err) {
      return text;
    }
  } else if (mimetype.type.startsWith("text/") || // `application/octet-stream` is the canonical "arbitrary binary" type
  // (RFC 2046) and must never be decoded as text, even when the response
  // carries a (misleading) `charset=utf-8` parameter — see #751.
  mimetype.parameters.charset?.toLowerCase() === "utf-8" && mimetype.type !== "application/octet-stream") {
    return response.text().catch(noop);
  } else {
    return response.arrayBuffer().catch(
      /* v8 ignore next -- @preserve */
      () => new ArrayBuffer(0)
    );
  }
}
function isJSONResponse(mimetype) {
  return mimetype.type === "application/json" || mimetype.type === "application/graphql-response+json" || mimetype.type === "application/scim+json";
}
function toErrorMessage(data) {
  if (typeof data === "string") {
    return data;
  }
  if (data instanceof ArrayBuffer) {
    return "Unknown error";
  }
  if (typeof data === "object" && data !== null && "message" in data) {
    const objectData = data;
    const suffix = "documentation_url" in objectData ? ` - ${objectData.documentation_url}` : "";
    return Array.isArray(objectData.errors) ? `${objectData.message}: ${objectData.errors.map((v) => JSONStringify(v)).join(", ")}${suffix}` : `${objectData.message}${suffix}`;
  }
  return `Unknown error: ${JSONStringify(data)}`;
}
function withDefaults2(oldEndpoint, newDefaults) {
  const endpoint2 = oldEndpoint.defaults(newDefaults);
  const newApi = function(route, parameters) {
    const endpointOptions = endpoint2.merge(route, parameters);
    if (!endpointOptions.request || !endpointOptions.request.hook) {
      return fetchWrapper(endpoint2.parse(endpointOptions));
    }
    const request2 = (route2, parameters2) => {
      return fetchWrapper(
        endpoint2.parse(endpoint2.merge(route2, parameters2))
      );
    };
    Object.assign(request2, {
      endpoint: endpoint2,
      defaults: withDefaults2.bind(null, endpoint2)
    });
    return endpointOptions.request.hook(request2, endpointOptions);
  };
  return Object.assign(newApi, {
    endpoint: endpoint2,
    defaults: withDefaults2.bind(null, endpoint2)
  });
}
var request = withDefaults2(endpoint, defaults_default);

// packages/dependency-release-action/src/github-ports.ts
var ACTIVE_STATUSES = /* @__PURE__ */ new Set([
  "queued",
  "in_progress",
  "waiting",
  "pending",
  "requested",
  "action_required"
]);
var RUNS_ROUTE = "GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs";
var toRun = ({ run: run2, workflow }) => ({
  id: run2.id,
  status: run2.status,
  conclusion: run2.conclusion,
  headSha: run2.head_sha,
  createdAt: run2.created_at,
  htmlUrl: run2.html_url,
  workflow
});
var toCommit = (commit) => ({
  sha: commit.sha,
  authorLogin: commit.author?.login,
  message: commit.commit.message
});
var errorMessage2 = (error) => error instanceof Error ? error.message : String(error);
var createGitHubPorts = ({
  request: request2,
  owner,
  repo,
  pollMs,
  retryLimit,
  now,
  sleep
}) => {
  const call = async ({
    route,
    params = {}
  }) => (await request2(route, { owner, repo, ...params })).data;
  const listRuns = async ({
    workflow,
    params
  }) => {
    const data = await call({
      route: RUNS_ROUTE,
      params: { workflow_id: workflow, ...params }
    });
    return data.workflow_runs.map((run2) => toRun({ run: run2, workflow }));
  };
  return {
    headOfBranch: async ({ branch }) => (await call({
      route: "GET /repos/{owner}/{repo}/branches/{branch}",
      params: { branch }
    })).commit.sha,
    tagSha: async ({ tag }) => {
      const { object } = await call({
        route: "GET /repos/{owner}/{repo}/git/ref/{ref}",
        params: { ref: `tags/${tag}` }
      });
      if (object.type !== "tag") return object.sha;
      const annotated = await call({
        route: "GET /repos/{owner}/{repo}/git/tags/{tag_sha}",
        params: { tag_sha: object.sha }
      });
      return annotated.object.sha;
    },
    commitsBetween: async ({ base, head }) => {
      const data = await call({
        route: "GET /repos/{owner}/{repo}/compare/{basehead}",
        params: { basehead: `${base}...${head}` }
      });
      return {
        commits: data.commits.map(toCommit),
        complete: data.total_commits === data.commits.length,
        diverged: data.status !== "ahead" && data.status !== "identical"
      };
    },
    latestRun: async ({ workflow, headSha }) => (await listRuns({
      workflow,
      params: { head_sha: headSha, per_page: 1 }
    }))[0],
    activeRuns: async ({ workflows }) => {
      const lists = await Promise.all(
        workflows.map(
          (workflow) => listRuns({ workflow, params: { per_page: 20 } })
        )
      );
      return lists.flat().filter((run2) => ACTIVE_STATUSES.has(run2.status));
    },
    readFile: async ({ path, ref }) => call({
      route: "GET /repos/{owner}/{repo}/contents/{path}",
      params: {
        path,
        ref,
        headers: { accept: "application/vnd.github.raw+json" }
      }
    }),
    moveTag: async ({ tag, sha }) => {
      await call({
        route: "PATCH /repos/{owner}/{repo}/git/refs/{ref}",
        params: { ref: `tags/${tag}`, sha, force: true }
      });
    },
    dispatchWorkflow: async ({ workflow, ref }) => {
      const data = await call({
        route: "POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches",
        params: { workflow_id: workflow, ref, return_run_details: true }
      });
      if (!data || typeof data.workflow_run_id !== "number") {
        throw new Error(`GitHub did not return a run for ${workflow}.`);
      }
      return { runId: data.workflow_run_id, htmlUrl: data.html_url ?? "" };
    },
    waitForRun: async ({ workflow, runId, timeoutMs }) => {
      const startedAt = now();
      let failures = 0;
      while (now() - startedAt < timeoutMs) {
        try {
          const run2 = toRun({
            run: await call({
              route: "GET /repos/{owner}/{repo}/actions/runs/{run_id}",
              params: { run_id: runId }
            }),
            workflow
          });
          failures = 0;
          if (run2.status === "completed") return run2;
        } catch (error) {
          failures++;
          if (failures >= retryLimit) {
            throw new Error(
              `Could not read ${workflow} run ${runId} after ${failures} attempts: ${errorMessage2(error)}`,
              { cause: error }
            );
          }
        }
        await sleep({ ms: pollMs });
      }
      throw new Error(`Timed out waiting for ${workflow}.`);
    }
  };
};

// packages/dependency-release-action/src/slack.ts
var postSlack = async ({
  webhookUrl,
  text,
  fetchFn
}) => {
  const response = await fetchFn(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text })
  });
  if (!response.ok) throw new Error(`Slack returned ${response.status}.`);
};

// packages/dependency-release-action/src/run.ts
var PAGE_TIMEOUT_MS = 3e4;
var POLL_MS = 15e3;
var POLL_RETRY_LIMIT = 5;
var run = async ({
  inputs,
  writeSummary
}) => {
  const github = createGitHubPorts({
    request: request.defaults({
      headers: { authorization: `token ${inputs.token}` }
    }),
    owner: inputs.owner,
    repo: inputs.repoName,
    pollMs: POLL_MS,
    retryLimit: POLL_RETRY_LIMIT,
    now: () => Date.now(),
    sleep: ({ ms }) => new Promise((resolve) => setTimeout(resolve, ms))
  });
  return runRelease({
    config: inputs.config,
    ports: {
      ...github,
      fetchPage: async ({ url }) => {
        const response = await fetch(url, {
          redirect: "follow",
          signal: AbortSignal.timeout(PAGE_TIMEOUT_MS)
        });
        return { status: response.status, body: await response.text() };
      },
      postAlert: ({ text }) => postSlack({ webhookUrl: inputs.slackWebhookUrl, text, fetchFn: fetch }),
      writeSummary
    }
  });
};

// packages/dependency-release-action/src/cli.ts
var environmentInputs = {
  "github-token": process.env["GITHUB_TOKEN"] ?? "",
  "slack-webhook-url": process.env["SLACK_WEBHOOK_URL"] ?? ""
};
var main = async () => {
  try {
    const { values } = parseArgs({
      options: {
        repo: { type: "string" },
        "run-url": { type: "string", default: "local run" },
        "main-branch": { type: "string" },
        "develop-workflow": { type: "string" },
        "staging-workflow": { type: "string" },
        "production-workflow": { type: "string" },
        "smoke-check-file": { type: "string" },
        "dry-run": { type: "boolean", default: false }
      }
    });
    const inputs = readInputs({
      get: (name) => {
        if (name in environmentInputs) return environmentInputs[name];
        const value = values[name];
        return value === void 0 ? "" : String(value);
      }
    });
    const outcome = await run({
      inputs,
      writeSummary: async ({ text }) => {
        console.log(text);
      }
    });
    console.log(`Outcome: ${outcome.kind}`);
    if (outcome.kind === "failed") process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
};
void main();
/*! Bundled license information:

content-type/dist/index.js:
  (*!
   * content-type
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

@octokit/request-error/dist-src/index.js:
  (* v8 ignore else -- @preserve -- Bug with vitest coverage where it sees an else branch that doesn't exist *)

@octokit/request/dist-bundle/index.js:
  (* v8 ignore next -- @preserve *)
  (* v8 ignore else -- @preserve *)
*/
