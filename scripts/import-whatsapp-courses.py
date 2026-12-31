#!/usr/bin/env python3

import argparse
import csv
import json
import mimetypes
import sys
import uuid
from collections import OrderedDict
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def load_csv(
    csv_path: Path,
    start_row: int | None = None,
    end_row: int | None = None,
) -> OrderedDict[str, list[dict[str, str]]]:
    courses: OrderedDict[str, list[dict[str, str]]] = OrderedDict()
    required_columns = {"nombre_curso", "leccion", "archivo"}

    if start_row is not None and start_row < 2:
        raise ValueError("start_row debe ser >= 2 (la fila 1 es el encabezado)")
    if end_row is not None and end_row < 2:
        raise ValueError("end_row debe ser >= 2 (la fila 1 es el encabezado)")
    if start_row is not None and end_row is not None and start_row > end_row:
        raise ValueError("start_row no puede ser mayor que end_row")

    with csv_path.open("r", encoding="utf-8-sig", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        columns = set(reader.fieldnames or [])
        missing = required_columns - columns
        if missing:
            raise ValueError(
                f"Faltan columnas en {csv_path}: {', '.join(sorted(missing))}"
            )

        for row_number, row in enumerate(reader, start=2):
            if start_row is not None and row_number < start_row:
                continue
            if end_row is not None and row_number > end_row:
                continue

            course_name = (row.get("nombre_curso") or "").strip()
            lesson_number = (row.get("leccion") or "").strip()
            file_name = (row.get("archivo") or "").strip()
            if not course_name or not lesson_number or not file_name:
                raise ValueError(
                    f"Fila {row_number}: nombre_curso, leccion y archivo son obligatorios"
                )
            if not lesson_number.isdigit() or int(lesson_number) < 1:
                raise ValueError(
                    f"Fila {row_number}: leccion debe ser un entero positivo"
                )
            courses.setdefault(course_name, []).append(
                {"leccion": lesson_number, "archivo": file_name}
            )

    if not courses:
        if start_row is not None or end_row is not None:
            raise ValueError(
                f"{csv_path} no contiene filas en el rango solicitado "
                f"(start_row={start_row}, end_row={end_row})"
            )
        raise ValueError(f"{csv_path} no contiene filas")
    return courses


def validate_files(
    courses: OrderedDict[str, list[dict[str, str]]],
    audio_dir: Path,
) -> None:
    for course_name, lessons in courses.items():
        seen_orders = set()
        for lesson in lessons:
            order = int(lesson["leccion"])
            if order in seen_orders:
                raise ValueError(
                    f"Curso {course_name}: leccion duplicada {order}"
                )
            seen_orders.add(order)
            file_path = audio_dir / lesson["archivo"]
            if not file_path.is_file():
                raise FileNotFoundError(
                    f"Curso {course_name}: no existe el archivo {file_path}"
                )


def json_request(
    base_url: str,
    path: str,
    payload: dict,
    secret: str | None,
) -> dict:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    request = Request(
        f"{base_url.rstrip('/')}{path}",
        data=body,
        headers=headers,
        method="POST",
    )
    return perform_request(request)


def multipart_request(
    base_url: str,
    path: str,
    fields: dict[str, str],
    file_path: Path,
    secret: str | None,
) -> dict:
    boundary = f"----HolyCourseBible{uuid.uuid4().hex}"
    chunks = []

    for name, value in fields.items():
        chunks.extend(
            [
                f"--{boundary}\r\n".encode(),
                f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode(),
                value.encode("utf-8"),
                b"\r\n",
            ]
        )

    mime_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    chunks.extend(
        [
            f"--{boundary}\r\n".encode(),
            (
                f'Content-Disposition: form-data; name="file"; '
                f'filename="{file_path.name}"\r\n'
            ).encode(),
            f"Content-Type: {mime_type}\r\n\r\n".encode(),
            file_path.read_bytes(),
            b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
    )

    headers = {
        "Accept": "application/json",
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    request = Request(
        f"{base_url.rstrip('/')}{path}",
        data=b"".join(chunks),
        headers=headers,
        method="POST",
    )
    return perform_request(request)


def perform_request(request: Request) -> dict:
    try:
        with urlopen(request, timeout=60) as response:
            body = response.read().decode("utf-8")
            return json.loads(body)
    except HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(
            f"HTTP {error.code} {request.full_url}: {detail}"
        ) from error
    except URLError as error:
        raise RuntimeError(
            f"No se pudo conectar a {request.full_url}: {error.reason}"
        ) from error
    except json.JSONDecodeError as error:
        raise RuntimeError(
            f"Respuesta JSON inválida de {request.full_url}: {error}"
        ) from error


def import_courses(
    courses: OrderedDict[str, list[dict[str, str]]],
    audio_dir: Path,
    base_url: str,
    secret: str | None,
    description: str,
    send_time_local: str,
    is_published: bool,
    dry_run: bool,
) -> None:
    for course_name, lessons in courses.items():
        print(f"\nCurso: {course_name} ({len(lessons)} lecciones)")
        course_payload = {
            "title": course_name,
            "description": description,
            "send_time_local": send_time_local,
            "is_published": is_published,
        }

        if dry_run:
            print("  [dry-run] POST /api/courses")
            course_id = "DRY-RUN-COURSE-ID"
        else:
            course_response = json_request(
                base_url, "/api/courses", course_payload, secret
            )
            course = course_response.get("course")
            course_id = course.get("id") if isinstance(course, dict) else None
            if not course_id:
                raise RuntimeError(
                    f"Respuesta inválida al crear {course_name}: {course_response}"
                )
            print(f"  Curso creado: {course_id}")

        for lesson in lessons:
            order = int(lesson["leccion"])
            file_path = audio_dir / lesson["archivo"]
            fields = {
                "order_index": str(order),
                "title": f"Lección {order}",
                "content_type": "audio",
                "caption": f"Curso {course_name} - Lección {order}",
            }
            if dry_run:
                print(
                    f"  [dry-run] POST /api/courses/{course_id}/lessons "
                    f"order={order} file={file_path}"
                )
                continue

            lesson_response = multipart_request(
                base_url,
                f"/api/courses/{course_id}/lessons",
                fields,
                file_path,
                secret,
            )
            lesson_data = lesson_response.get("lesson")
            lesson_id = (
                lesson_data.get("id") if isinstance(lesson_data, dict) else None
            )
            if not lesson_id:
                raise RuntimeError(
                    f"Respuesta inválida al agregar lección {order} "
                    f"de {course_name}: {lesson_response}"
                )
            print(f"  Lección {order} creada: {lesson_id}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Importa cursos y audios desde courses.csv usando la API."
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=Path("WhatsApp_Chat/courses.csv"),
        help="CSV generado por whatsapp-chat-to-csv.py.",
    )
    parser.add_argument(
        "--audio-dir",
        type=Path,
        default=Path("WhatsApp_Chat"),
        help="Carpeta donde están los archivos .m4a.",
    )
    parser.add_argument(
        "--base-url",
        default="http://localhost:3000",
        help="URL base de Holy Course Bible.",
    )
    parser.add_argument(
        "--secret",
        default=None,
        help="Bearer secret para entornos no dev/desktop.",
    )
    parser.add_argument(
        "--description",
        default="",
        help="Descripción usada para todos los cursos.",
    )
    parser.add_argument(
        "--send-time",
        default="07:00",
        help="Hora local de envío HH:MM para todos los cursos.",
    )
    parser.add_argument(
        "--published",
        action="store_true",
        help="Crea los cursos publicados.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Valida CSV/archivos y muestra llamadas sin crear registros.",
    )
    parser.add_argument(
        "start_row_pos",
        nargs="?",
        type=int,
        default=None,
        help="(Opcional) Fila inicial del CSV a leer (inclusive, 2 = primera fila de datos).",
    )
    parser.add_argument(
        "end_row_pos",
        nargs="?",
        type=int,
        default=None,
        help="(Opcional) Fila final del CSV a leer (inclusive).",
    )
    parser.add_argument(
        "--start-row",
        type=int,
        default=None,
        help="Fila inicial del CSV a leer (inclusive, 2 = primera fila de datos). Opcional.",
    )
    parser.add_argument(
        "--end-row",
        type=int,
        default=None,
        help="Fila final del CSV a leer (inclusive). Opcional.",
    )
    args = parser.parse_args()

    start_row = args.start_row if args.start_row is not None else args.start_row_pos
    end_row = args.end_row if args.end_row is not None else args.end_row_pos

    try:
        courses = load_csv(args.csv, start_row=start_row, end_row=end_row)
        validate_files(courses, args.audio_dir)
        import_courses(
            courses=courses,
            audio_dir=args.audio_dir,
            base_url=args.base_url,
            secret=args.secret,
            description=args.description,
            send_time_local=args.send_time,
            is_published=args.published,
            dry_run=args.dry_run,
        )
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Error: {error}", file=sys.stderr)
        raise SystemExit(1) from error


if __name__ == "__main__":
    main()
