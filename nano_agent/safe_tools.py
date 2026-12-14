"""Allowlisted operations. No shell, deletion, overwrite or network tools."""
import ast
import math
import operator
import os
from pathlib import Path
import re
import stat

MAX_BYTES = 32768
EXTENSIONS = {".txt", ".md", ".html", ".css", ".js", ".json", ".csv"}
RESERVED = {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"} | {
    f"{prefix}{n}" for prefix in ("COM", "LPT") for n in range(1, 10)
}
OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
       ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}

def calculate(expression):
    if not isinstance(expression, str) or len(expression) > 160:
        raise ValueError("Expresión inválida")
    tree = ast.parse(expression.strip(), mode="eval")
    if sum(1 for _ in ast.walk(tree)) > 48:
        raise ValueError("Expresión demasiado compleja")
    def bounded(x):
        if type(x) not in (int, float) or abs(x) > 10**12 or not math.isfinite(x):
            raise ValueError("Número fuera de rango")
        return x
    def visit(node):
        if isinstance(node, ast.Constant):
            return bounded(node.value)
        if isinstance(node, ast.UnaryOp) and type(node.op) in (ast.UAdd, ast.USub):
            value = visit(node.operand)
            return bounded(value if isinstance(node.op, ast.UAdd) else -value)
        if isinstance(node, ast.BinOp) and type(node.op) in OPS:
            return bounded(OPS[type(node.op)](visit(node.left), visit(node.right)))
        raise ValueError("Operación no permitida")
    return visit(tree.body)

def checked_stat(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400:
        raise ValueError("Enlaces y reparse points no permitidos")
    return info

class Workspace:
    def __init__(self, root):
        self.root = Path(os.path.abspath(root))
        for parent in reversed(self.root.parents):
            info = checked_stat(parent)
            if info is None or not stat.S_ISDIR(info.st_mode):
                raise ValueError("Ancestro inválido")
        self.root.mkdir(exist_ok=True)
        self._check_root()

    def _check_root(self):
        for p in (*reversed(self.root.parents), self.root):
            info = checked_stat(p)
            if info is None or not stat.S_ISDIR(info.st_mode):
                raise ValueError("Workspace o ancestro inválido")

    def path(self, name, *, root_ok=False, file_only=False):
        self._check_root()
        if root_ok and name == ".":
            return self.root
        if not isinstance(name, str) or not name or len(name) > 180:
            raise ValueError("Ruta inválida")
        parts = name.replace("\\", "/").split("/")
        if len(parts) > 8:
            raise ValueError("Ruta demasiado profunda")
        p = self.root
        for i, part in enumerate(parts):
            if (not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_. -]{0,79}", part)
                or part.endswith((" ", "."))
                or part.split(".")[0].rstrip(" ").upper() in RESERVED):
                raise ValueError("Ruta no autorizada")
            p = p / part
            info = checked_stat(p)
            if i < len(parts) - 1 and (info is None or not stat.S_ISDIR(info.st_mode)):
                raise ValueError("Directorio padre inexistente o inválido")
            if info and not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
                raise ValueError("Tipo de archivo no permitido")
            if info and stat.S_ISREG(info.st_mode) and info.st_nlink != 1:
                raise ValueError("Hardlinks no permitidos")
        if file_only and p.suffix.lower() not in EXTENSIONS:
            raise ValueError("Extensión no permitida")
        if not p.resolve().is_relative_to(self.root.resolve()):
            raise ValueError("Ruta fuera del workspace")
        return p

    def create_file(self, path, content):
        p = self.path(path, file_only=True)
        if not isinstance(content, str):
            raise ValueError("Contenido inválido")
        data = content.encode("utf-8")
        if len(data) > MAX_BYTES:
            raise ValueError("Contenido demasiado grande")
        with p.open("xb") as f:
            f.write(data)
        return f"Creado: {p.relative_to(self.root)} ({len(data)} bytes)"

    def pdf_path(self, path):
        p = self.path(path)
        if p.suffix.lower() != ".pdf":
            raise ValueError("create_pdf requiere extensión .pdf")
        return p

    def create_pdf(self, path, title, style, content):
        from pdf_engine import render_pdf
        p = self.pdf_path(path)
        if p.exists():
            raise FileExistsError("El PDF ya existe; no se sobrescribe")
        data = render_pdf(title, style, content)
        p = self.pdf_path(path)  # Recheck after rendering, before exclusive creation.
        with p.open("xb") as f:
            f.write(data)
        return f"PDF creado: {p.relative_to(self.root)} ({len(data)} bytes)"

    def create_folder(self, path):
        p = self.path(path)
        p.mkdir(exist_ok=False)
        return f"Carpeta creada: {p.relative_to(self.root)}"

    def read_file(self, path):
        p = self.path(path, file_only=True)
        info = checked_stat(p)
        if info is None or not stat.S_ISREG(info.st_mode) or info.st_size > MAX_BYTES:
            raise ValueError("Archivo inválido o demasiado grande")
        with p.open("rb") as f:
            data = f.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("Archivo demasiado grande")
        return data.decode("utf-8")

    def list_files(self, path):
        p = self.path(path, root_ok=True)
        result = []
        with os.scandir(p) as items:
            for i, item in enumerate(items):
                if i >= 100:
                    result.append("(listado limitado a 100 entradas)")
                    break
                try:
                    child = self.path(str(Path(item.path).relative_to(self.root)))
                    info = checked_stat(child)
                    if info is None:
                        continue
                    if stat.S_ISDIR(info.st_mode):
                        result.append(item.name + "/")
                    elif child.suffix.lower() in EXTENSIONS | {".pdf"}:
                        result.append(item.name)
                except (ValueError, OSError):
                    continue
        return "\n".join(sorted(result)) or "(vacío)"

FIELDS = {"reply": {"content"}, "create_file": {"path", "content"},
          "create_pdf": {"path", "title", "style", "content"},
          "create_folder": {"path"}, "read_file": {"path"},
          "list_files": {"path"}, "calculate": {"expression"}}
WRITE_TOOLS = {"create_file", "create_folder", "create_pdf"}

def validate(action):
    if type(action) is not dict or type(action.get("tool")) is not str:
        raise ValueError("Acción inválida")
    tool = action["tool"]
    if tool not in FIELDS or set(action) != FIELDS[tool] | {"tool"}:
        raise ValueError("Herramienta o argumentos no permitidos")
    if any(type(v) is not str or len(v.encode("utf-8")) > MAX_BYTES for v in action.values()):
        raise ValueError("Argumentos inválidos")
    if tool == "create_pdf":
        from pdf_engine import validate_spec
        validate_spec(action["title"], action["style"], action["content"])
    return tool

def execute(workspace, action, *, approve=None):
    tool = validate(action)
    args = {k: v for k, v in action.items() if k != "tool"}
    if tool in WRITE_TOOLS:
        if tool == "create_pdf":
            workspace.pdf_path(args["path"])
        else:
            workspace.path(args["path"], file_only=tool == "create_file")
        if approve is None or not approve(action):
            return "Cancelado: no se escribió nada."
    if tool == "reply":
        return "Texto del modelo (sin acción): " + args["content"]
    if tool == "calculate":
        return str(calculate(args["expression"]))
    return getattr(workspace, tool)(**args)
