#!/usr/bin/env python3

import argparse
import csv
import re
import sys
from pathlib import Path


MESSAGE_RE = re.compile(
    r"^\d{1,2}/\d{1,2}/\d{2},\s+\d{1,2}:\d{2}\s+-\s+([^:]+):\s*(.*)$"
)
ATTACHED_AUDIO_RE = re.compile(
    r"^(.+\.(?:m4a|mp3|opus|ogg|wav|aac))\s+\(file attached\)\s*$",
    re.IGNORECASE,
)
LESSON_NUMBER_RE = re.compile(r"^#?\s*(\d+)\s*$")
COURSE_PATTERNS = (
    re.compile(r"\bsería\s+(?:el\s+(?:de|libro\s+de)\s+)?(.+?)\s*[.!?]?\s*$", re.I),
    re.compile(r"\bva\s+a\s+ser\s+(?:el\s+(?:de|libro\s+de)\s+)?(.+?)\s*[.!?]?\s*$", re.I),
    re.compile(r"\bveo\s+es\s+(?:el\s+de\s+)?(.+?)\s*[.!?]?\s*$", re.I),
)


def clean_course_name(value: str) -> str:
    value = value.strip(" \t\"'.,!?")
    value = re.sub(r"\s+", " ", value)
    return value


def find_course(message: str) -> str | None:
    for pattern in COURSE_PATTERNS:
        match = pattern.search(message)
        if match:
            course = clean_course_name(match.group(1))
            if course:
                return course
    return None


def parse_messages(text: str):
    for line in text.splitlines():
        match = MESSAGE_RE.match(line)
        if match:
            yield match.group(1).strip(), match.group(2).strip()


def generate_rows(text: str, course_sender: str):
    current_course = None
    pending_audio = []
    rows = []

    for sender, message in parse_messages(text):
        course = (
            find_course(message)
            if sender.lower() == course_sender.lower()
            else None
        )
        if course:
            current_course = course

        audio_match = ATTACHED_AUDIO_RE.match(message)
        if audio_match:
            pending_audio.append((current_course, audio_match.group(1)))
            continue

        lesson_match = LESSON_NUMBER_RE.match(message)
        if lesson_match and sender.lower() == "diego f biblia" and pending_audio:
            course, audio = pending_audio.pop(0)
            if course:
                rows.append((course, lesson_match.group(1), audio))
            else:
                print(
                    f"Advertencia: el audio {audio} apareció antes de detectar un curso.",
                    file=sys.stderr,
                )

    for course, audio in pending_audio:
        print(
            f"Advertencia: el audio {audio} no tiene número de lección asociado"
            + (f" para {course}." if course else "."),
            file=sys.stderr,
        )

    return rows


def write_csv(rows, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8-sig", newline="") as csv_file:
        writer = csv.writer(csv_file)
        writer.writerow(("nombre_curso", "leccion", "archivo"))
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Convierte audios y números de lección de WhatsApp a CSV."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=Path("WhatsApp_Chat/WhatsApp_Chat.txt"),
        help="Archivo exportado de WhatsApp.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("WhatsApp_Chat/courses.csv"),
        help="Archivo CSV de salida.",
    )
    parser.add_argument(
        "--course-sender",
        default="Andres Arias",
        help="Nombre del remitente que selecciona el curso.",
    )
    args = parser.parse_args()

    try:
        text = args.input.read_text(encoding="utf-8-sig")
    except OSError as error:
        parser.error(f"no se pudo leer {args.input}: {error}")

    rows = generate_rows(text, args.course_sender)
    write_csv(rows, args.output)
    print(f"Se generaron {len(rows)} filas en {args.output}")


if __name__ == "__main__":
    main()
