"""Catalogs shared by leads, prospects, quotes and, later, projects and goals (system design §3.3).

No model is imported here: apps.people uses these lists and apps.sales.models depends on apps.people.
"""
from django.db import models


class Origin(models.TextChoices):
    REFERRAL = "referral", "Indicação"
    CLIENT_BASE = "client_base", "Base de clientes"
    INSTALLATION = "installation", "Instalação"
    EVENT = "event", "Evento"
    INSTAGRAM = "instagram", "Instagram"
    WEBSITE = "website", "Site"


class Sector(models.TextChoices):
    SOLAR = "solar", "Energia Solar"
    CLIMATE = "climate", "Climatização"
    POOL = "pool", "Piscina"
    ELECTRICAL = "electrical", "Elétrica"


class ServiceType(models.TextChoices):
    SOLAR_RESIDENTIAL = "solar_residential", "Fotovoltaico residencial"
    SOLAR_COMMERCIAL = "solar_commercial", "Fotovoltaico comercial"
    SOLAR_RURAL = "solar_rural", "Fotovoltaico rural"
    SOLAR_STORAGE = "solar_storage", "Armazenamento de energia"
    BOILER = "boiler", "Boiler"
    SOLAR_HEATER = "solar_heater", "Aquecedor solar"
    POOL_HEATING = "pool_heating", "Aquecimento de piscina"
    POOL_AUTOMATION = "pool_automation", "Automação"
    ELECTRICAL_UPGRADE = "electrical_upgrade", "Adequação"
    SERVICE_ENTRANCE = "service_entrance", "Padrão de entrada"
    MAINTENANCE = "maintenance", "Manutenção"
    EV_CHARGER = "ev_charger", "Carregador veicular"


SECTOR_TYPES = {
    Sector.SOLAR: [ServiceType.SOLAR_RESIDENTIAL, ServiceType.SOLAR_COMMERCIAL, ServiceType.SOLAR_RURAL,
                   ServiceType.SOLAR_STORAGE],
    Sector.CLIMATE: [ServiceType.BOILER, ServiceType.SOLAR_HEATER],
    Sector.POOL: [ServiceType.POOL_HEATING, ServiceType.POOL_AUTOMATION],
    Sector.ELECTRICAL: [ServiceType.ELECTRICAL_UPGRADE, ServiceType.SERVICE_ENTRANCE, ServiceType.MAINTENANCE,
                        ServiceType.EV_CHARGER],
}

# Every service type starts from this quote checklist until the team edits its own.
GENERIC_CHECKLIST = (
    "Dados do cliente conferidos",
    "Informações técnicas recebidas",
    "Fotos do local recebidas",
    "Visita técnica feita, se necessária",
    "Arquivo do orçamento no Drive",
)
