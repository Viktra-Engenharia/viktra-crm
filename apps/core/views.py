from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.shortcuts import render


def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        database = True
    except DatabaseError:
        database = False
    return JsonResponse(
        {"status": "ok" if database else "error", "db": database, "last_backup_age_hours": None},
        status=200 if database else 503,
    )


def home(request):
    return render(request, "home.html")
