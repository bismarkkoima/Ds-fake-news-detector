package com.repreceipt.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class LogicTest {
    private fun d(s: String) = LocalDate.parse(s)

    @Test fun periodsEndOnTheLastPaidDay() {
        assertEquals(d("2027-01-11"), Plan.MONTH.endFrom(d("2026-12-12")))
        assertEquals(d("2026-12-31"), Plan.MONTH.endFrom(d("2026-12-01")))
        assertEquals(d("2027-02-27"), Plan.MONTH.endFrom(d("2027-01-31")))
        assertEquals(d("2026-12-07"), Plan.WEEK.endFrom(d("2026-12-01")))
        assertEquals(d("2026-12-01"), Plan.SESSION.endFrom(d("2026-12-01")))
        assertEquals(d("2027-11-30"), Plan.YEAR.endFrom(d("2026-12-01")))
    }

    @Test fun periodLabels() {
        assertEquals("December 2026", periodLabel(d("2026-12-01"), d("2026-12-31")))
        assertEquals("January 2027 – March 2027", periodLabel(d("2027-01-01"), d("2027-03-31")))
        assertEquals("12 Dec 2026 – 11 Jan 2027", periodLabel(d("2026-12-12"), d("2027-01-11")))
        assertEquals("5 Dec 2026", periodLabel(d("2026-12-05"), d("2026-12-05")))
    }

    @Test fun renewalContinuesOrRestarts() {
        val today = d("2026-12-29")
        assertEquals(d("2027-01-01"), nextStart(d("2026-12-31"), today))
        assertEquals(d("2026-12-30"), nextStart(today, today))
        assertEquals(today, nextStart(d("2026-12-28"), today))
        assertEquals(today, nextStart(null, today))
    }

    @Test fun standings() {
        val today = d("2026-12-29")
        assertEquals(Standing.NEW, standing(null, today))
        assertEquals(Standing.LAPSED, standing(d("2026-12-28"), today))
        assertEquals(Standing.SOON, standing(today, today))
        assertEquals(Standing.SOON, standing(d("2027-01-01"), today))
        assertEquals(Standing.PAID, standing(d("2027-01-02"), today))
        assertEquals("Ended yesterday", standingText(d("2026-12-28"), today))
        assertEquals("Ends today", standingText(today, today))
    }

    @Test fun amounts() {
        assertEquals(250000L, parseAmount("2,500"))
        assertEquals(4950L, parseAmount(" 49.5 "))
        assertEquals(4950L, parseAmount("49.500"))
        for (bad in listOf("", "0", "-5", "abc", "1.234", "1e12")) assertNull(bad, parseAmount(bad))
        assertEquals("KSh 2,500", money("KSh", 250000))
        assertEquals("USD 49.50", money("USD", 4950))
    }

    @Test fun phoneNumbers() {
        assertEquals("254712345678", internationalDigits("0712 345 678", "254"))
        assertEquals("254712345678", internationalDigits("+254 712-345-678", "44"))
        assertEquals("254712345678", internationalDigits("254712345678", "254"))
        assertEquals("254712345678", internationalDigits("712345678", "254"))
        assertEquals("447700900123", internationalDigits("00447700900123", "254"))
        assertNull(internationalDigits("0712345678", ""))
        assertNull(internationalDigits("", "254"))
        assertNull(internationalDigits("12", "254"))
    }
}
