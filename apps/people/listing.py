"""What the lists of people share: the search, the filters and the duplicate warning."""
import re
import unicodedata

from django.db.models import Q

from apps.core.models import TeamMember
from apps.people import services
from apps.people.models import Lead


def fold(text):
    """Without case and accents, so that "ibate" finds "Ibaté"."""
    plain = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in plain if not unicodedata.combining(c))


def searched(query, *, phone, text):
    """The search box: part of the text, or three or more digits of the phone."""
    if not query:
        return True
    digits = re.sub(r"\D", "", query)
    return (len(digits) >= 3 and digits in re.sub(r"\D", "", phone)) or fold(query) in fold(text)


def responsibles(relation):
    """The filter's options: who works here, and who left but still looks after someone."""
    people = TeamMember.objects.filter(Q(active=True) | Q(**{f"{relation}__isnull": False})).distinct()
    return [(person.pk, person.name) for person in people]


def selects(params, rows):
    """For ui/filters.html; rows are (name, label, empty option, [(value, label)])."""
    return [{"name": name, "label": label, "empty": empty, "options": options, "value": params.get(name, "")}
            for name, label, empty, options in rows]


def duplicate_warning(data, seen, record=None):
    """§3.2: what to warn about before saving; nothing once the person has seen all of it.

    `record` is the lead or prospect being edited, never a duplicate of itself.
    """
    if record is not None and (data["name"], data["phone"]) == (record.name, record.phone):
        return []
    itself = {} if record is None else {"exclude_lead" if isinstance(record, Lead) else "exclude_client": record}
    found = []
    for duplicate in services.possible_duplicates(data["name"], data["phone"], **itself):
        other = duplicate.record
        if isinstance(other, Lead):
            code, kind = other.code, "lead"
        else:
            code, kind = other.psp_code, "já é cliente" if other.is_client else "já é prospect"
        found.append({"code": code, "name": other.name, "kind": kind, "phone": other.phone,
                      "reasons": " e ".join(duplicate.reasons)})
    return found if {d["code"] for d in found} - set(seen.split(",")) else []
