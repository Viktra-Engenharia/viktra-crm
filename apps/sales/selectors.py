"""Sales queries that other apps' services need. Apart from services.py, which imports those apps."""
from django.db.models import Exists, OuterRef, QuerySet

from apps.people.models import Client
from apps.sales.models import Quote, Status


def lost_prospects() -> QuerySet[Client]:
    """§4.1: the Perdidos tab of Leads, prospects whose quotes are all lost or cancelled."""
    quotes = Quote.objects.filter(client=OuterRef("pk"))
    over = [Status.LOST, Status.CANCELLED]
    sold = Quote.all_objects.filter(client=OuterRef("pk"), status=Status.WON)  # hidden sales count too
    return Client.objects.filter(Exists(quotes), ~Exists(quotes.exclude(status__in=over)), ~Exists(sold))
