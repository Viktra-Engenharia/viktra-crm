"""What the screen says about indicators and periods. The counting itself is in services.py: keep the texts true."""
from dataclasses import dataclass
from datetime import date

from apps.goals.models import ORIGIN_INDICATORS, SECTOR_INDICATORS, Indicator, PeriodKind

MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
          "novembro", "dezembro"]


@dataclass(frozen=True)
class About:
    group: str
    credit: str
    how: str


# In the order the screen shows them.
CATALOG = {
    Indicator.NEW_LEADS: About(
        "Prospecção", "Responsável pelo lead",
        "Leads cadastrados no período, inclusive os que já viraram prospect."),
    Indicator.CONVERSIONS: About(
        "Prospecção", "Responsável pelo prospect",
        "Leads que viraram prospect no período."),
    Indicator.CONTACTS: About(
        "Prospecção", "Quem registrou",
        "Ligações, mensagens, e-mails, reuniões e visitas registrados em leads, prospects e clientes, com data "
        "até hoje. Reunião de entrega só conta depois de realizada. Contatos de leads arquivados ficam fora."),
    Indicator.FOLLOW_UPS: About(
        "Prospecção", "Quem registrou",
        "Contatos ligados a um orçamento que já tinha um contato anterior, mesmo de antes do período. Cada contato "
        "conta uma vez, ainda que ligado a vários orçamentos. Já estão contados em Contatos registrados."),
    Indicator.TECHNICAL_VISITS: About(
        "Prospecção", "Quem participou",
        "Contatos do tipo Visita técnica com data dentro do período e até hoje."),
    Indicator.QUOTES_SENT: About(
        "Funil", "Responsável pelo orçamento",
        "Orçamentos com data de envio ao cliente dentro do período, qualquer que seja a situação."),
    Indicator.VALUE_SENT: About(
        "Funil", "Responsável pelo orçamento",
        "Soma do valor dos orçamentos enviados ao cliente no período."),
    Indicator.VALUE_WON: About(
        "Fechamento", "Responsável pelo orçamento",
        "Soma do valor dos orçamentos ganhos, pela data em que foram ganhos."),
    Indicator.SALES: About(
        "Fechamento", "Responsável pelo orçamento",
        "Número de orçamentos ganhos no período."),
    Indicator.VALUE_RECEIVED: About(
        "Financeiro", "Responsável pelo orçamento",
        "Soma dos pagamentos, pela data em que o dinheiro entrou, mesmo que a venda tenha sido cancelada depois. "
        "Pagamento estornado não conta."),
    Indicator.AFTER_SALES_MEETINGS: About(
        "Pós-venda", "Quem participou",
        "Contatos da área de pós-venda já realizados: reunião, visita técnica, apresentação de orçamento, contato "
        "do tipo Pós-venda e reunião de entrega realizada. Ligação, WhatsApp e e-mail não contam."),
    Indicator.COMPLETED_PROJECTS: About(
        "Pós-venda", "Responsável técnico do projeto",
        "Projetos com a situação Concluída e a data de conclusão no período."),
}
GROUPS = list(dict.fromkeys(about.group for about in CATALOG.values()))


def filters_of(indicator):
    """Which optional filters the indicator accepts, in words."""
    found = [word for word, allowed in (("setor", SECTOR_INDICATORS), ("origem", ORIGIN_INDICATORS))
             if indicator in allowed]
    return ", ".join(found) or "—"


def month_label(month):
    return f"{MONTHS[month.month - 1]} de {month.year}"


def short_month(month):
    return f"{MONTHS[month.month - 1][:3]}/{month.year % 100:02d}"


def period_label(kind, start):
    if kind == PeriodKind.YEAR:
        return f"ano de {start.year}"
    if kind == PeriodKind.QUARTER:
        return f"{(start.month - 1) // 3 + 1}º trimestre de {start.year}"
    return month_label(start)


def shift_month(month, months):
    """The first day of the month that many months away."""
    year, index = divmod(month.year * 12 + month.month - 1 + months, 12)
    return date(year, index + 1, 1)
