"""Compile short Java method submissions in a fresh, local macOS sandbox."""

import base64
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import selectors
import time

JDK = Path("/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home")
if not (JDK / "bin/java").exists():
    JDK = Path(subprocess.check_output(["/usr/libexec/java_home"], text=True).strip())
PROFILE = """
(version 1)
(deny default)
(import "system.sb")
(allow sysctl-read file-read-metadata)
(allow process-exec (literal (param "BIN")))
(allow file-read* (literal "/dev/null" "/dev/random" "/dev/urandom") (subpath (param "JDK")) (subpath (param "JOB")))
(allow file-map-executable (subpath (param "JDK")))
(allow file-write* (literal "/dev/null"))
"""


def run(job, binary, args):
    exe = str(JDK / "bin" / binary)
    policy = PROFILE
    compiling = binary == "javac"
    if compiling:
        policy += '(allow file-write* (subpath (param "JOB")))'
    flags = [
        "-XX:-UsePerfData",
        "-XX:+DisableAttachMechanism",
        "-XX:ActiveProcessorCount=1",
        "-XX:+UseSerialGC",
        "-Xss512k",
        "-Xmx96m",
        "-Djava.awt.headless=true",
        "-Dfile.encoding=UTF-8",
    ]
    if compiling:
        flags = ["-J" + flag for flag in flags]
    cmd = [
        "/usr/bin/sandbox-exec",
        "-D",
        "BIN=" + exe,
        "-D",
        "JDK=" + str(JDK),
        "-D",
        "JOB=" + job,
        "-p",
        policy,
        exe,
        *flags,
        *args,
    ]
    # Bound output while the process is running, including compiler diagnostics.
    limit = 16_000
    timeout = 9 if compiling else 3
    deadline = time.monotonic() + timeout
    output = bytearray()
    with (
        subprocess.Popen(
            cmd,
            cwd=job,
            env={"LANG": "en_US.UTF-8", "HOME": job, "TMPDIR": job},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        ) as proc,
        selectors.DefaultSelector() as selector,
    ):
        try:
            selector.register(proc.stdout, selectors.EVENT_READ)
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0 or not selector.select(remaining):
                    raise subprocess.TimeoutExpired(cmd, timeout)
                data = proc.stdout.read1(4096)
                if not data:
                    break
                output.extend(data)
                if len(output) > limit:
                    return 1, "Output limit exceeded."
            status = proc.wait(timeout=max(0, deadline - time.monotonic()))
            return status, output.decode("utf-8", "replace")
        finally:
            if proc.poll() is None:
                proc.kill()


def clean(code):
    # Ignore comments, string and character literals for exercise constraint checks.
    return re.sub(
        r"""//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'""", " ", code, flags=re.S
    )


def rule_error(q, code):
    if len(code) > 14_000:
        return "请将代码缩短到 14,000 个字符以内。"
    text = clean(code)
    if "\\u" in code or re.search(
        r"\b(package|import|native|Runtime|ProcessBuilder|System|Thread|ClassLoader|Class|Unsafe|Process|Files|Path|File|reflect|javafx|javax|jdk|sun|io|net|nio|concurrent)\b",
        text,
    ):
        return "请只写题目要求的方法或类，使用返回值交给测试。已导入 java.util.*，请去掉 import、输出语句和系统调用。"
    if q.get("recursive"):
        if re.search(r"\b(for|while|do|stream|parallelStream|forEach|IntStream|Stream)\b", text):
            return "题目要求递归，不能使用循环或流。"
        methods = list(
            re.finditer(
                r"\bstatic\s+(?:final\s+)?[\w<>\[\], ]+?\s+(\w+)\s*\([^(){};]*\)\s*\{", text
            )
        )
        if q.get("helper") and len(methods) < 2:
            return "题目要求单独定义递归辅助方法。"
        for i, method in enumerate(methods):
            end = methods[i + 1].start() if i + 1 < len(methods) else len(text)
            if re.search(r"\b" + re.escape(method[1]) + r"\s*\(", text[method.end() : end]):
                break
        else:
            return "没有检测到递归调用，请检查方法是否调用自身。"
    if q["id"] in ("splitLabel", "expandMarks", "countLeaps", "foldsFlat") and re.search(
        r"\b(matches|replaceAll|replaceFirst|Pattern|Matcher|regex)\b", text
    ):
        return "这题限制使用正则表达式。"
    if q["id"] == "splitLabel" and re.search(r"\b(StringBuilder|StringBuffer|append)\b", text):
        return "请按题意使用 String 方法。"
    return ""


def source(q, code, tag):
    tests = []
    for test in q["tests"]:
        call = test["call"]
        result_type = (
            "var"
            if q["id"] == "Ticket"
            else q["signature"].split("(")[0].rsplit(" ", 1)[0].removeprefix("public static ")
        )
        tests.append(
            "try { "
            + result_type
            + " actual = "
            + call
            + "; show(String.valueOf(actual)); } catch (Throwable err) { fail(err); }"
        )
    return (
        """import java.util.*;
public class Answer {
"""
        + code
        + """
private static void show(String value) {
    if(value.length()>350) value=value.substring(0,350)+"…";
    System.out.println("TAG=" + java.util.Base64.getEncoder().encodeToString(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
}
private static void fail(Throwable error) {
    System.out.println("TAG!" + error.getClass().getSimpleName());
}
public static void main(String[] args) {
""".replace("TAG", tag)
        + "\n".join(tests)
        + "\n}}"
    )


def compile_message(output, code):
    where = re.search(r"Answer.java:(\d+): error: (.+)", output)
    if not where:
        return "编译未完成。请检查方法签名和花括号。" + output[:200]
    line = int(where[1]) - 2
    msg = where[2]
    if line > len(code.splitlines()):
        return "测试程序无法调用你的代码。检查方法名、参数、返回类型以及是否缺少右花括号。" + msg
    detail = output.splitlines()[:5]
    hint = "检查该行及其上一行。"
    if "incompatible types" in msg or "cannot be converted" in output:
        hint = "核对实参和返回值的类型。charAt 返回 char，substring 返回 String。"
    elif "missing return" in msg:
        hint = "检查每一条执行路径是否都有返回值。"
    elif "cannot find symbol" in msg:
        hint = "请检查大小写、变量作用域，以及数组的 length 和字符串的 length()。"
    elif "expected" in msg:
        hint = "核对分号、括号以及空格处是否重复写了 return。"
    return "第 " + str(max(1, line)) + " 行 · " + hint + "\n" + "\n".join([msg] + detail[1:])[:620]


def grade_code(q, code):
    error = rule_error(q, code)
    if error:
        return {"score": 0, "message": error}
    tag = secrets.token_hex(12)
    with tempfile.TemporaryDirectory(dir="/private/tmp") as job:
        Path(job, "Answer.java").write_text(source(q, code, tag))
        try:
            status, data = run(
                job,
                "javac",
                [
                    "-proc:none",
                    "--release",
                    "17",
                    "-encoding",
                    "UTF-8",
                    "-Xmaxerrs",
                    "3",
                    "Answer.java",
                ],
            )
            if status:
                return {"score": 0, "message": compile_message(data, code)}
            status, data = run(job, "java", ["-cp", ".", "Answer"])
        except subprocess.TimeoutExpired:
            return {
                "score": 0,
                "message": "运行超时。请检查循环条件和递归参数是否一直向终止条件靠近。",
            }
    outputs = []
    for line in data.splitlines():
        if line.startswith(tag + "="):
            outputs.append(
                (base64.b64decode(line[len(tag) + 1 :]).decode("utf8", "replace"), False)
            )
        if line.startswith(tag + "!"):
            outputs.append((line[len(tag) + 1 :], True))
    if status or len(outputs) != len(q["tests"]):
        return {"score": 0, "message": "运行中断，请检查内存使用、返回值和递归深度。"}
    results = []
    for test, (actual, exception) in zip(q["tests"], outputs):
        expected = test["expected"]
        ok = ("!" + actual if exception else actual) == expected
        results.append({**test, "actual": actual, "ok": ok})
    count = sum(t["ok"] for t in results)
    msg = f"{count} / {len(results)} 个测试通过。"
    failed = next((t for t in results if not t["ok"]), None)
    if failed:
        actual = failed["actual"]
        if actual == "StackOverflowError":
            msg += "递归调用栈溢出，检查终止条件和参数变化。"
        elif "IndexOutOfBounds" in actual:
            msg += "访问下标之前，先核对数组或字符串长度。"
        elif actual == "NullPointerException":
            msg += "调用方法之前，先确认对象不为 null。"
        else:
            msg += "从第一个失败样例开始，逐步核对中间值。"
    return {
        "score": round(q["points"] * count / len(results), 1),
        "message": msg,
        "cases": results,
    }
